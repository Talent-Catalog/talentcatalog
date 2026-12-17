# Get the current AWS region from the provider configuration
data "aws_region" "current" {}

# Security Groups
resource "aws_security_group" "fargate" {
  name   = "${var.app}-${var.env}-fargate-sg"
  vpc_id = module.vpc.vpc_id

  ingress {
    description      = "Container port"
    protocol         = "tcp"
    from_port        = var.container_port
    to_port          = var.container_port
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }

  egress {
    protocol    = "-1"
    from_port   = 0
    to_port     = 0
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "alb" {
  name   = "${var.app}-${var.env}-alb-sg"
  vpc_id = module.vpc.vpc_id

  ingress {
    description      = "Http access port"
    protocol         = "tcp"
    from_port        = 80
    to_port          = 80
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }

  ingress {
    description      = "Https access port"
    protocol         = "tcp"
    from_port        = 443
    to_port          = 443
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }

  egress {
    protocol    = "-1"
    from_port   = 0
    to_port     = 0
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# IAM Roles and Policies
resource "aws_iam_role" "ecs_task_execution_role" {
  name = "${var.app}-${var.env}-fargate-task-execution-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow",
        Principal = {
          Service = "ecs-tasks.amazonaws.com"
        }
        Action = "sts:AssumeRole"
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "ecs_task_execution_role_policy_attachment" {
  role       = aws_iam_role.ecs_task_execution_role.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy_attachment" "ecs_task_execution_role_policy_attachment_ssm" {
  role       = aws_iam_role.ecs_task_execution_role.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMReadOnlyAccess"
}

resource "aws_iam_role_policy_attachment" "ecs_task_execution_role_policy_attachment_ecr" {
  role       = aws_iam_role.ecs_task_execution_role.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly"
}

resource "aws_iam_role" "ecs_task_role" {
  name = "${var.app}-${var.env}-fargate-task-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow",
        Principal = {
          Service = "ecs-tasks.amazonaws.com"
        }
        Action = "sts:AssumeRole"
      }
    ]
  })
}

locals {
  s3_data_bucket_arns = compact([
    var.s3_bucket != "" ? "arn:aws:s3:::${var.s3_bucket}" : "",
    var.translations_bucket != "" ? "arn:aws:s3:::${var.translations_bucket}" : "",
    var.candidate_files_bucket != "" ? "arn:aws:s3:::${var.candidate_files_bucket}" : ""
  ])
  s3_data_object_arns = [for arn in local.s3_data_bucket_arns : "${arn}/*"]
}

resource "aws_iam_policy" "ecs_task_s3_policy" {
  name = "${var.app}-${var.env}-fargate-task-s3-policy"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:ListBucket",
          "s3:GetBucketLocation"
        ]
        Resource = local.s3_data_bucket_arns
      },
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject",
          "s3:AbortMultipartUpload"
        ]
        Resource = local.s3_data_object_arns
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "ecs_task_role_policy_attachment_s3" {
  role       = aws_iam_role.ecs_task_role.name
  policy_arn = aws_iam_policy.ecs_task_s3_policy.arn
}

# Allow the application running in ECS to invoke the configured Bedrock LLM.
#
# Bedrock authentication uses the ECS task role through the standard AWS
# credential provider chain. No static AWS credentials or Bedrock API key
# are required by the application.
resource "aws_iam_policy" "ecs_task_bedrock_policy" {
  name = "${var.app}-${var.env}-fargate-task-bedrock-policy"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "bedrock:InvokeModel"
        ]
        Resource = [
          "arn:aws:bedrock:${data.aws_region.current.id}::foundation-model/*"
        ]
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "ecs_task_role_policy_attachment_bedrock" {
  role       = aws_iam_role.ecs_task_role.name
  policy_arn = aws_iam_policy.ecs_task_bedrock_policy.arn
}

# ALB
module "alb" {
  source             = "terraform-aws-modules/alb/aws"
  version            = "~> 6.0"
  name               = "${var.app}-${var.env}"
  load_balancer_type = "application"

  vpc_id          = module.vpc.vpc_id
  subnets         = module.vpc.public_subnets
  security_groups = [aws_security_group.alb.id]
  target_groups = [
    {
      name_prefix      = "app-"
      backend_protocol = "HTTP"
      backend_port     = var.container_port
      target_type      = "ip"
      health_check = {
        enabled             = true
        interval            = 65
        path                = "/actuator/health"
        port                = "traffic-port"
        healthy_threshold   = 2
        unhealthy_threshold = 5
        timeout             = 60
        protocol            = "HTTP"
        matcher             = "200"
      }
      targets = {}
    }
  ]

  https_listeners = [
    {
      port               = 443
      protocol           = "HTTPS"
      certificate_arn    = aws_acm_certificate_validation.this.certificate_arn
      target_group_index = 0
    }
  ]

  http_tcp_listeners = var.cloudfront_enable ? [
    {
      action_type        = "forward"
      port               = 80
      protocol           = "HTTP"
      target_group_index = 0
      redirect           = {}
    }
    ] : [
    {
      action_type        = "redirect"
      port               = 80
      protocol           = "HTTP"
      target_group_index = 0
      redirect = {
        port        = "443"
        protocol    = "HTTPS"
        status_code = "HTTP_301"
      }
    }
  ]

  tags = merge(
    {
      Name = "${var.app}-${var.env}"
    },
    var.common_tags,
    {
      Component = "alb"
      Purpose   = "public-ingress"
    }
  )
}

# CloudWatch Logs
resource "aws_cloudwatch_log_group" "logs" {
  name              = "/fargate/service/${var.app}-${var.env}-fargate-log"
  retention_in_days = "14"
}

# ECS
# The container's configuration is injected from SSM Parameter Store by reference:
# each entry's valueFrom ARN is resolved by the ECS agent when the task starts, not at
# plan time. A newly added parameter therefore reaches the task definition in the same
# plan/apply that creates it, and SecureString values are never written into the task
# definition in plain text.
#
# To add a parameter, add one reference to local.ssm_parameters below. The env var name
# is derived from the parameter resource's own name attribute (the last segment of
# /${var.app}/${var.env}/NAME) so it can never drift from the SSM name.
locals {
  ssm_parameters = concat(
    [
      aws_ssm_parameter.s3_bucket,
      aws_ssm_parameter.translations_bucket,
      aws_ssm_parameter.translations_folder,
      aws_ssm_parameter.s3_region,
      aws_ssm_parameter.duolingo_api_secret,
      aws_ssm_parameter.email_default,
      aws_ssm_parameter.email_password,
      aws_ssm_parameter.email_test_override,
      aws_ssm_parameter.email_user,
      aws_ssm_parameter.email_type,
      aws_ssm_parameter.environment,
      aws_ssm_parameter.drive_id,
      aws_ssm_parameter.drive_rootfolder,
      aws_ssm_parameter.drive_list_folders_id,
      aws_ssm_parameter.drive_list_folders_root_id,
      aws_ssm_parameter.drive_private_key,
      aws_ssm_parameter.drive_private_key_id,
      aws_ssm_parameter.gradle_home,
      aws_ssm_parameter.java_home,
      aws_ssm_parameter.jwt_secret,
      aws_ssm_parameter.logbuilder_include_cpu_utilization,
      aws_ssm_parameter.logbuilder_include_memory_utilization,
      aws_ssm_parameter.m2,
      aws_ssm_parameter.m2_home,
      aws_ssm_parameter.preset_api_token,
      aws_ssm_parameter.preset_secret,
      aws_ssm_parameter.preset_workspace_id,
      aws_ssm_parameter.redis_host,
      aws_ssm_parameter.redis_port,
      aws_ssm_parameter.server_port,
      aws_ssm_parameter.server_url,
      aws_ssm_parameter.sf_base_classic_url,
      aws_ssm_parameter.sf_base_lightning_url,
      aws_ssm_parameter.sf_base_login_url,
      aws_ssm_parameter.sf_consumer_key,
      aws_ssm_parameter.sf_private_key,
      aws_ssm_parameter.sf_user,
      aws_ssm_parameter.slack_channel_id,
      aws_ssm_parameter.slack_token,
      aws_ssm_parameter.spring_client_url,
      aws_ssm_parameter.spring_datasource_password,
      aws_ssm_parameter.spring_datasource_url,
      aws_ssm_parameter.spring_datasource_username,
      aws_ssm_parameter.spring_db_pool_max,
      aws_ssm_parameter.spring_db_pool_min,
      aws_ssm_parameter.spring_servlet_max_file_size,
      aws_ssm_parameter.spring_servlet_max_request_size,
      aws_ssm_parameter.tc_boot_admin_password,
      aws_ssm_parameter.tc_api_key,
      aws_ssm_parameter.tc_api_url,
      aws_ssm_parameter.tc_cors_urls,
      aws_ssm_parameter.tc_db_copy_config,
      aws_ssm_parameter.tc_destinations,
      aws_ssm_parameter.tc_skills_extraction_api_url,
      aws_ssm_parameter.tc_vector_embedding_api_url,
      aws_ssm_parameter.translation_password,
      aws_ssm_parameter.web_admin,
      aws_ssm_parameter.web_portal,
      aws_ssm_parameter.tc_instance_type,
    ],
    # Conditionally created parameters. The splat yields an empty list when count = 0,
    # so these are only included in the environments that create them.
    aws_ssm_parameter.aws_access_key[*],
    aws_ssm_parameter.aws_secret_key[*],
    aws_ssm_parameter.candidate_files_bucket[*],
  )

  container_secrets = [for p in local.ssm_parameters : {
    name      = reverse(split("/", p.name))[0]
    valueFrom = p.arn
  }]
}

module "ecs" {
  source = "terraform-aws-modules/ecs/aws"

  cluster_name = "${var.app}-${var.env}"

  cluster_configuration = {
    execute_command_configuration = {
      logging = "OVERRIDE"
      log_configuration = {
        cloud_watch_log_group_name = "/aws/ecs/aws-ec2"
      }
    }
  }

  # Module v7+ uses explicit capacity providers and strategy.
  cluster_capacity_providers = ["FARGATE", "FARGATE_SPOT"]
  default_capacity_provider_strategy = {
    FARGATE = {
      weight = 50
    }
    FARGATE_SPOT = {
      weight = 50
    }
  }

  tags = merge(
    {
      Name = "${var.app}-${var.env}"
    },
    var.common_tags,
    {
      Component = "ecs"
    }
  )
}

resource "aws_ecs_service" "web-app" {
  name            = "${var.app}-${var.env}"
  cluster         = module.ecs.cluster_id
  task_definition = aws_ecs_task_definition.web-app.arn
  desired_count   = var.ecs_tasks_count
  launch_type     = "FARGATE"

  load_balancer {
    target_group_arn = module.alb.target_group_arns[0]
    container_name   = "${var.app}-${var.env}"
    container_port   = var.container_port
  }

  network_configuration {
    security_groups  = [aws_security_group.fargate.id]
    subnets          = module.vpc.public_subnets
    assign_public_ip = true
  }
  health_check_grace_period_seconds = 300

  tags = merge(
    {
      Name = "${var.app}-${var.env}"
    },
    var.common_tags,
    {
      Component = "ecs"
    }
  )
}

resource "aws_ecs_task_definition" "web-app" {
  family                   = "${var.app}-${var.env}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  execution_role_arn       = aws_iam_role.ecs_task_execution_role.arn
  task_role_arn            = aws_iam_role.ecs_task_role.arn
  cpu                      = var.fargate_cpu
  memory                   = var.fargate_memory
  container_definitions = jsonencode([
    {
      name                   = "${var.app}-${var.env}"
      image                  = var.container_image
      essential              = true
      readonlyRootFilesystem = false
      secrets                = local.container_secrets
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = "/fargate/service/${var.app}-${var.env}-fargate-log"
          awslogs-stream-prefix = "ecs"
          awslogs-region        = data.aws_region.current.id
        }
      }
      portMappings = [
        {
          containerPort = var.container_port
          hostPort      = var.container_port
        }
      ]
    }
  ])
}
