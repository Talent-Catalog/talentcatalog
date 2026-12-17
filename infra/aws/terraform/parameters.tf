# SSM Parameters
# All values are provided by the environment's main.tf (non-secrets) or passed through
# from secrets.auto.tfvars (secrets). Terraform is the source of truth for all parameter values.

# Legacy TBB S3 credentials (TC-1560). Only created when enable_legacy_s3_credentials = true.
# Terraform forbids sensitive values in count, so the gate is a separate bool rather than a
# test on the credential values themselves. The preconditions catch the case where the feature
# is enabled but secrets.auto.tfvars does not supply the values.
resource "aws_ssm_parameter" "aws_access_key" {
  count = var.enable_legacy_s3_credentials ? 1 : 0

  name  = "/${var.app}/${var.env}/AWS_CREDENTIALS_ACCESSKEY"
  type  = "String"
  value = trimspace(var.aws_access_key)

  lifecycle {
    precondition {
      condition     = var.aws_access_key != ""
      error_message = "aws_access_key must be set (in secrets.auto.tfvars) when enable_legacy_s3_credentials = true. Set enable_legacy_s3_credentials = false for environments that should have no legacy TBB S3 credentials."
    }
  }
}

resource "aws_ssm_parameter" "aws_secret_key" {
  count = var.enable_legacy_s3_credentials ? 1 : 0

  name  = "/${var.app}/${var.env}/AWS_CREDENTIALS_SECRETKEY"
  type  = "SecureString"
  value = trimspace(var.aws_secret_key)

  lifecycle {
    precondition {
      condition     = var.aws_secret_key != ""
      error_message = "aws_secret_key must be set (in secrets.auto.tfvars) when enable_legacy_s3_credentials = true. Set enable_legacy_s3_credentials = false for environments that should have no legacy TBB S3 credentials."
    }
  }
}

# Adding count above changes these resources' state addresses from aws_ssm_parameter.aws_access_key
# to aws_ssm_parameter.aws_access_key[0] (same for aws_secret_key). These moved blocks let roots
# that keep the credentials re-use the existing state entries instead of destroying and recreating
# the parameters.
moved {
  from = aws_ssm_parameter.aws_access_key
  to   = aws_ssm_parameter.aws_access_key[0]
}

moved {
  from = aws_ssm_parameter.aws_secret_key
  to   = aws_ssm_parameter.aws_secret_key[0]
}

resource "aws_ssm_parameter" "s3_bucket" {
  name  = "/${var.app}/${var.env}/AWS_S3_BUCKETNAME"
  type  = "String"
  value = trimspace(var.s3_bucket)
}

resource "aws_ssm_parameter" "translations_bucket" {
  name  = "/${var.app}/${var.env}/S3_TRANSLATIONS_BUCKET"
  type  = "String"
  value = trimspace(var.translations_bucket)
}

resource "aws_ssm_parameter" "translations_folder" {
  name  = "/${var.app}/${var.env}/S3_TRANSLATIONS_FOLDER"
  type  = "String"
  value = trimspace(var.translations_folder)
}

resource "aws_ssm_parameter" "s3_region" {
  name  = "/${var.app}/${var.env}/S3_REGION"
  type  = "String"
  value = trimspace(var.s3_region)
}

resource "aws_ssm_parameter" "candidate_files_bucket" {
  count = var.cloudfront_enable ? 1 : 0
  name  = "/${var.app}/${var.env}/S3_CANDIDATE_FILES_BUCKET"
  type  = "String"
  value = trimspace(aws_s3_bucket.candidate_files[0].bucket)
}

resource "aws_ssm_parameter" "duolingo_api_secret" {
  name  = "/${var.app}/${var.env}/DUOLINGO_API_APISECRET"
  type  = "SecureString"
  value = trimspace(var.duolingo_api_secret)
}

resource "aws_ssm_parameter" "email_default" {
  name  = "/${var.app}/${var.env}/EMAIL_DEFAULTEMAIL"
  type  = "String"
  value = trimspace(var.email_default)
}

resource "aws_ssm_parameter" "email_password" {
  name  = "/${var.app}/${var.env}/EMAIL_PASSWORD"
  type  = "SecureString"
  value = trimspace(var.email_password)
}

resource "aws_ssm_parameter" "email_test_override" {
  name  = "/${var.app}/${var.env}/EMAIL_TESTOVERRIDEEMAIL"
  type  = "String"
  value = trimspace(var.email_test_override)
}

resource "aws_ssm_parameter" "email_user" {
  name  = "/${var.app}/${var.env}/EMAIL_USER"
  type  = "String"
  value = trimspace(var.email_user)
}

resource "aws_ssm_parameter" "email_type" {
  name  = "/${var.app}/${var.env}/EMAIL_TYPE"
  type  = "String"
  value = trimspace(var.email_type)
}

resource "aws_ssm_parameter" "environment" {
  name  = "/${var.app}/${var.env}/ENVIRONMENT"
  type  = "String"
  value = trimspace(var.environment)
}

resource "aws_ssm_parameter" "drive_id" {
  name  = "/${var.app}/${var.env}/GOOGLE_DRIVE_CANDIDATEDATADRIVEID"
  type  = "SecureString"
  value = trimspace(var.drive_id)
}

resource "aws_ssm_parameter" "drive_rootfolder" {
  name  = "/${var.app}/${var.env}/GOOGLE_DRIVE_CANDIDATEROOTFOLDERID"
  type  = "SecureString"
  value = trimspace(var.drive_rootfolder)
}

resource "aws_ssm_parameter" "drive_list_folders_id" {
  name  = "/${var.app}/${var.env}/GOOGLE_DRIVE_LISTFOLDERSDRIVEID"
  type  = "SecureString"
  value = trimspace(var.drive_list_folders_id)
}

resource "aws_ssm_parameter" "drive_list_folders_root_id" {
  name  = "/${var.app}/${var.env}/GOOGLE_DRIVE_LISTFOLDERSROOTID"
  type  = "SecureString"
  value = trimspace(var.drive_list_folders_root_id)
}

resource "aws_ssm_parameter" "drive_private_key" {
  name  = "/${var.app}/${var.env}/GOOGLE_DRIVE_PRIVATEKEY"
  type  = "SecureString"
  value = trimspace(var.drive_private_key)
}

resource "aws_ssm_parameter" "drive_private_key_id" {
  name  = "/${var.app}/${var.env}/GOOGLE_DRIVE_PRIVATEKEYID"
  type  = "SecureString"
  value = trimspace(var.drive_private_key_id)
}

resource "aws_ssm_parameter" "gradle_home" {
  name  = "/${var.app}/${var.env}/GRADLE_HOME"
  type  = "String"
  value = trimspace(var.gradle_home)
}

resource "aws_ssm_parameter" "java_home" {
  name  = "/${var.app}/${var.env}/JAVA_HOME"
  type  = "String"
  value = trimspace(var.java_home)
}

resource "aws_ssm_parameter" "jwt_secret" {
  name  = "/${var.app}/${var.env}/JWT_SECRET"
  type  = "SecureString"
  value = trimspace(var.jwt_secret)
}

resource "aws_ssm_parameter" "logbuilder_include_cpu_utilization" {
  name  = "/${var.app}/${var.env}/LOGBUILDER_INCLUDE_CPU_UTILIZATION"
  type  = "String"
  value = trimspace(var.logbuilder_include_cpu_utilization)
}

resource "aws_ssm_parameter" "logbuilder_include_memory_utilization" {
  name  = "/${var.app}/${var.env}/LOGBUILDER_INCLUDE_MEMORY_UTILIZATION"
  type  = "String"
  value = trimspace(var.logbuilder_include_memory_utilization)
}

resource "aws_ssm_parameter" "m2" {
  name  = "/${var.app}/${var.env}/M2"
  type  = "String"
  value = trimspace(var.m2)
}

resource "aws_ssm_parameter" "m2_home" {
  name  = "/${var.app}/${var.env}/M2_HOME"
  type  = "String"
  value = trimspace(var.m2_home)
}

resource "aws_ssm_parameter" "preset_api_token" {
  name  = "/${var.app}/${var.env}/PRESET_API_TOKEN"
  type  = "SecureString"
  value = trimspace(var.preset_api_token)
}

resource "aws_ssm_parameter" "preset_secret" {
  name  = "/${var.app}/${var.env}/PRESET_SECRET"
  type  = "SecureString"
  value = trimspace(var.preset_secret)
}

resource "aws_ssm_parameter" "preset_workspace_id" {
  name  = "/${var.app}/${var.env}/PRESET_WORKSPACE_ID"
  type  = "SecureString"
  value = trimspace(var.preset_workspace_id)
}

resource "aws_ssm_parameter" "redis_host" {
  name  = "/${var.app}/${var.env}/REDIS_HOST"
  type  = "String"
  value = trimspace(var.cache_enable ? aws_elasticache_replication_group.redis[0].primary_endpoint_address : var.redis_host)
}

resource "aws_ssm_parameter" "redis_port" {
  name  = "/${var.app}/${var.env}/REDIS_PORT"
  type  = "String"
  value = trimspace(var.cache_enable ? tostring(var.cache_port) : var.redis_port)
}

resource "aws_ssm_parameter" "server_port" {
  name  = "/${var.app}/${var.env}/SERVER_PORT"
  type  = "String"
  value = trimspace(var.server_port)
}

resource "aws_ssm_parameter" "server_url" {
  name  = "/${var.app}/${var.env}/SERVER_URL"
  type  = "String"
  value = trimspace(var.server_url)
}

resource "aws_ssm_parameter" "sf_base_classic_url" {
  name  = "/${var.app}/${var.env}/SF_BASE_CLASSIC_URL"
  type  = "String"
  value = trimspace(var.sf_base_classic_url)
}

resource "aws_ssm_parameter" "sf_base_lightning_url" {
  name  = "/${var.app}/${var.env}/SF_BASE_LIGHTNING_URL"
  type  = "String"
  value = trimspace(var.sf_base_lightning_url)
}

resource "aws_ssm_parameter" "sf_base_login_url" {
  name  = "/${var.app}/${var.env}/SF_BASE_LOGIN_URL"
  type  = "String"
  value = trimspace(var.sf_base_login_url)
}

resource "aws_ssm_parameter" "sf_consumer_key" {
  name  = "/${var.app}/${var.env}/SF_CONSUMER_KEY"
  type  = "SecureString"
  value = trimspace(var.sf_consumer_key)
}

resource "aws_ssm_parameter" "sf_private_key" {
  name  = "/${var.app}/${var.env}/SF_PRIVATE_KEY"
  type  = "SecureString"
  value = trimspace(var.sf_private_key)
}

resource "aws_ssm_parameter" "sf_user" {
  name  = "/${var.app}/${var.env}/SF_USER"
  type  = "SecureString"
  value = trimspace(var.sf_user)
}

resource "aws_ssm_parameter" "slack_channel_id" {
  name  = "/${var.app}/${var.env}/SLACK_CHANNEL_ID"
  type  = "String"
  value = trimspace(var.slack_channel_id)
}

resource "aws_ssm_parameter" "slack_token" {
  name  = "/${var.app}/${var.env}/SLACK_TOKEN"
  type  = "SecureString"
  value = trimspace(var.slack_token)
}

resource "aws_ssm_parameter" "spring_client_url" {
  name  = "/${var.app}/${var.env}/SPRING_BOOT_ADMIN_CLIENT_URL"
  type  = "String"
  value = trimspace(var.spring_client_url)
}

resource "aws_ssm_parameter" "spring_datasource_password" {
  name  = "/${var.app}/${var.env}/SPRING_DATASOURCE_PASSWORD"
  type  = "SecureString"
  value = trimspace(var.spring_datasource_password)
}

resource "aws_ssm_parameter" "spring_datasource_url" {
  name = "/${var.app}/${var.env}/SPRING_DATASOURCE_URL"
  type = "String"
  # Explicit spring_datasource_url takes precedence (e.g. connecting to legacy external TC DB).
  # Falls back to auto-populated RDS endpoint when db_enable=true and no explicit URL is provided.
  value = trimspace(var.spring_datasource_url != "" ? var.spring_datasource_url : (var.db_enable ? "jdbc:postgresql://${module.database[0].db_instance_endpoint}/${var.db_name}" : ""))
}

resource "aws_ssm_parameter" "spring_datasource_username" {
  name  = "/${var.app}/${var.env}/SPRING_DATASOURCE_USERNAME"
  type  = "String"
  value = trimspace(var.spring_datasource_username)
}

resource "aws_ssm_parameter" "spring_db_pool_max" {
  name  = "/${var.app}/${var.env}/SPRING_DBPOOL_MAX"
  type  = "String"
  value = trimspace(var.spring_db_pool_max)
}

resource "aws_ssm_parameter" "spring_db_pool_min" {
  name  = "/${var.app}/${var.env}/SPRING_DBPOOL_MIN"
  type  = "String"
  value = trimspace(var.spring_db_pool_min)
}

resource "aws_ssm_parameter" "spring_servlet_max_file_size" {
  name  = "/${var.app}/${var.env}/SPRING_SERVLET_MULTIPART_MAX_FILE_SIZE"
  type  = "String"
  value = trimspace(var.spring_servlet_max_file_size)
}

resource "aws_ssm_parameter" "spring_servlet_max_request_size" {
  name  = "/${var.app}/${var.env}/SPRING_SERVLET_MULTIPART_MAX_REQUEST_SIZE"
  type  = "String"
  value = trimspace(var.spring_servlet_max_request_size)
}

resource "aws_ssm_parameter" "tc_boot_admin_password" {
  name  = "/${var.app}/${var.env}/TC_BOOT_ADMIN_PASSWORD"
  type  = "SecureString"
  value = trimspace(var.tc_boot_admin_password)
}

resource "aws_ssm_parameter" "tc_api_key" {
  name  = "/${var.app}/${var.env}/TC_API_KEY"
  type  = "SecureString"
  value = trimspace(var.tc_api_key)
}

resource "aws_ssm_parameter" "tc_api_url" {
  name  = "/${var.app}/${var.env}/TC_API_URL"
  type  = "String"
  value = trimspace(var.tc_api_url)
}

resource "aws_ssm_parameter" "tc_cors_urls" {
  name  = "/${var.app}/${var.env}/TC_CORS_URLS"
  type  = "String"
  value = trimspace(var.tc_cors_urls)
}

resource "aws_ssm_parameter" "tc_db_copy_config" {
  name  = "/${var.app}/${var.env}/TC_PARTNER_DBCOPY_CONFIG"
  type  = "String"
  value = trimspace(var.tc_db_copy_config)
}

resource "aws_ssm_parameter" "tc_destinations" {
  name  = "/${var.app}/${var.env}/TC_DESTINATIONS"
  type  = "String"
  value = trimspace(var.tc_destinations)
}

resource "aws_ssm_parameter" "tc_skills_extraction_api_url" {
  name  = "/${var.app}/${var.env}/TC_SKILLS_EXTRACTION_API_URL"
  type  = "String"
  value = trimspace(var.tc_skills_extraction_api_url)
}

resource "aws_ssm_parameter" "tc_vector_embedding_api_url" {
  name  = "/${var.app}/${var.env}/TC_VECTOR_EMBEDDING_API_URL"
  type  = "String"
  value = trimspace(var.tc_vector_embedding_api_url)
}

resource "aws_ssm_parameter" "translation_password" {
  name  = "/${var.app}/${var.env}/TRANSLATION_PASSWORD"
  type  = "SecureString"
  value = trimspace(var.translation_password)
}

resource "aws_ssm_parameter" "web_admin" {
  name  = "/${var.app}/${var.env}/WEB_ADMIN"
  type  = "String"
  value = trimspace(var.web_admin)
}

resource "aws_ssm_parameter" "web_portal" {
  name  = "/${var.app}/${var.env}/WEB_PORTAL"
  type  = "String"
  value = trimspace(var.web_portal)
}

resource "aws_ssm_parameter" "tc_instance_type" {
  name  = "/${var.app}/${var.env}/TC_INSTANCE_TYPE"
  type  = "String"
  value = trimspace(var.tc_instance_type)
}
