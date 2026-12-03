resource "aws_s3_bucket" "candidate_files" {
  count  = var.cloudfront_enable ? 1 : 0
  bucket = var.candidate_files_bucket

  tags = merge(
    {
      Name = var.candidate_files_bucket
    },
    var.common_tags,
    {
      Purpose = "Candidate attachments"
    },
    # Vanta user data classification, set per environment (TC-1524)
    var.candidate_files_vanta_tags
  )
}

resource "aws_s3_bucket_public_access_block" "candidate_files" {
  count  = var.cloudfront_enable ? 1 : 0
  bucket = aws_s3_bucket.candidate_files[0].id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "candidate_files" {
  count  = var.cloudfront_enable ? 1 : 0
  bucket = aws_s3_bucket.candidate_files[0].id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_versioning" "candidate_files" {
  count  = var.cloudfront_enable ? 1 : 0
  bucket = aws_s3_bucket.candidate_files[0].id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_policy" "candidate_files" {
  count  = var.cloudfront_enable ? 1 : 0
  bucket = aws_s3_bucket.candidate_files[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowCloudFrontRead"
        Effect = "Allow"
        Principal = {
          Service = "cloudfront.amazonaws.com"
        }
        Action   = "s3:GetObject"
        Resource = "${aws_s3_bucket.candidate_files[0].arn}/*"
        Condition = {
          StringEquals = {
            "AWS:SourceArn" = aws_cloudfront_distribution.main[0].arn
          }
        }
      }
    ]
  })
}

resource "aws_s3_bucket" "translations" {
  bucket = var.translations_bucket

  tags = merge(
    {
      Name = var.translations_bucket
    },
    var.common_tags,
    {
      Purpose = "Translations"
    }
  )
}

resource "aws_s3_bucket_public_access_block" "translations" {
  bucket = aws_s3_bucket.translations.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "translations" {
  bucket = aws_s3_bucket.translations.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_versioning" "translations" {
  bucket = aws_s3_bucket.translations.id

  versioning_configuration {
    status = "Enabled"
  }
}

# Staging performance history. Only opc-staging enables it.
data "aws_caller_identity" "performance_history" {
  count = var.performance_history_enabled ? 1 : 0
}

resource "aws_s3_bucket" "performance_history" {
  count  = var.performance_history_enabled ? 1 : 0
  bucket = var.performance_history_bucket_name

  tags = merge(
    { Name = var.performance_history_bucket_name },
    var.common_tags,
    {
      Purpose               = "Staging performance history"
      VantaContainsUserData = "false"
      VantaUserDataStored   = "None - sanitized performance measurements only"
    }
  )

  lifecycle {
    prevent_destroy = true

    precondition {
      condition = (
        var.env == "opc-staging" && var.environment == "staging" &&
        data.aws_caller_identity.performance_history[0].account_id == "164804461258"
      )
      error_message = "Performance history belongs to the OPC staging AWS account only."
    }
  }
}

resource "aws_s3_bucket_public_access_block" "performance_history" {
  count  = var.performance_history_enabled ? 1 : 0
  bucket = aws_s3_bucket.performance_history[0].id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "performance_history" {
  count  = var.performance_history_enabled ? 1 : 0
  bucket = aws_s3_bucket.performance_history[0].id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_versioning" "performance_history" {
  count  = var.performance_history_enabled ? 1 : 0
  bucket = aws_s3_bucket.performance_history[0].id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_ownership_controls" "performance_history" {
  count  = var.performance_history_enabled ? 1 : 0
  bucket = aws_s3_bucket.performance_history[0].id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_policy" "performance_history" {
  count  = var.performance_history_enabled ? 1 : 0
  bucket = aws_s3_bucket.performance_history[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyInsecureTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.performance_history[0].arn, "${aws_s3_bucket.performance_history[0].arn}/*"]
      Condition = {
        Bool = { "aws:SecureTransport" = "false" }
      }
    }]
  })

  depends_on = [aws_s3_bucket_public_access_block.performance_history]
}

# Reuse the existing CI/CD user without changing its ECR permissions.
data "aws_iam_user" "performance_history_ci" {
  count     = var.performance_history_enabled ? 1 : 0
  user_name = var.performance_history_ci_user_name
}

resource "aws_iam_role" "performance_history" {
  count = var.performance_history_enabled ? 1 : 0
  name  = "opc-staging-performance-history"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { AWS = data.aws_iam_user.performance_history_ci[0].arn }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = var.common_tags

  depends_on = [aws_s3_bucket.performance_history]
}

# Performance tests currently support TBB staging only.
# GRN permissions can be added when GRN performance tests are introduced.
resource "aws_iam_role_policy" "performance_history" {
  count = var.performance_history_enabled ? 1 : 0
  name  = "opc-staging-performance-history-policy"
  role  = aws_iam_role.performance_history[0].name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = aws_s3_bucket.performance_history[0].arn
        Condition = {
          StringLike = {
            "s3:prefix" = ["staging/tbb/history/*", "staging/tbb/baseline.json"]
          }
        }
      },
      {
        Effect = "Allow"
        Action = "s3:GetObject"
        Resource = [
          "${aws_s3_bucket.performance_history[0].arn}/staging/tbb/history/*.json",
          "${aws_s3_bucket.performance_history[0].arn}/staging/tbb/baseline.json"
        ]
      },
      {
        Effect   = "Allow"
        Action   = "s3:PutObject"
        Resource = "${aws_s3_bucket.performance_history[0].arn}/staging/tbb/history/*.json"
        Condition = {
          StringEquals = { "s3:if-none-match" = "*" }
        }
      },
      {
        Effect   = "Allow"
        Action   = "s3:PutObject"
        Resource = "${aws_s3_bucket.performance_history[0].arn}/staging/tbb/baseline.json"
      }
    ]
  })
}
