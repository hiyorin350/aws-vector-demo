locals {
  source_documents_bucket_arn = var.source_documents_bucket_name != "" ? "arn:${var.aws_partition}:s3:::${var.source_documents_bucket_name}" : null
  source_documents_object_arn = local.source_documents_bucket_arn != null ? "${local.source_documents_bucket_arn}/*" : null
  source_manifest_prefix      = trim(var.source_documents_manifest_prefix, "/")
  source_documents_prefix     = trim(var.source_documents_prefix, "/")
  source_manifest_object_arn  = local.source_documents_bucket_arn != null ? "${local.source_documents_bucket_arn}/${local.source_manifest_prefix}/*" : null
}

data "archive_file" "s3_ingest_lambda" {
  count = var.enable_s3_ingest_lambda ? 1 : 0

  type        = "zip"
  source_dir  = "${path.module}/../lambda/s3-ingest"
  output_path = "${path.module}/build/s3-ingest-lambda.zip"
}

data "aws_iam_policy_document" "s3_ingest_lambda_assume_role" {
  count = var.enable_s3_ingest_lambda ? 1 : 0

  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

data "aws_iam_policy_document" "s3_ingest_lambda" {
  count = var.enable_s3_ingest_lambda ? 1 : 0

  statement {
    sid = "WriteLogs"

    actions = [
      "logs:CreateLogGroup",
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]

    resources = ["*"]
  }

  statement {
    sid = "ReadSourceDocuments"

    actions = [
      "s3:GetObject",
    ]

    resources = [
      local.source_documents_object_arn,
    ]
  }

  statement {
    sid = "ManageVectorManifests"

    actions = [
      "s3:GetObject",
      "s3:PutObject",
      "s3:DeleteObject",
    ]

    resources = [
      local.source_manifest_object_arn,
    ]
  }

  statement {
    sid = "UseDemoIndex"

    actions = [
      "s3vectors:GetIndex",
      "s3vectors:PutVectors",
      "s3vectors:DeleteVectors",
    ]

    resources = [
      local.index_arn,
    ]
  }

  statement {
    sid = "InvokeEmbeddingModel"

    actions = [
      "bedrock:InvokeModel",
    ]

    resources = ["*"]
  }
}

resource "aws_iam_role" "s3_ingest_lambda" {
  count = var.enable_s3_ingest_lambda ? 1 : 0

  name               = var.s3_ingest_lambda_name
  assume_role_policy = data.aws_iam_policy_document.s3_ingest_lambda_assume_role[0].json
  tags               = var.tags
}

resource "aws_iam_role_policy" "s3_ingest_lambda" {
  count = var.enable_s3_ingest_lambda ? 1 : 0

  name   = "${var.s3_ingest_lambda_name}-inline"
  role   = aws_iam_role.s3_ingest_lambda[0].id
  policy = data.aws_iam_policy_document.s3_ingest_lambda[0].json
}

resource "aws_cloudwatch_log_group" "s3_ingest_lambda" {
  count = var.enable_s3_ingest_lambda ? 1 : 0

  name              = "/aws/lambda/${var.s3_ingest_lambda_name}"
  retention_in_days = var.s3_ingest_lambda_log_retention_days
  tags              = var.tags
}

resource "aws_lambda_function" "s3_ingest" {
  count = var.enable_s3_ingest_lambda ? 1 : 0

  function_name    = var.s3_ingest_lambda_name
  role             = aws_iam_role.s3_ingest_lambda[0].arn
  runtime          = "nodejs22.x"
  handler          = "index.handler"
  timeout          = var.s3_ingest_lambda_timeout
  memory_size      = var.s3_ingest_lambda_memory_size
  filename         = data.archive_file.s3_ingest_lambda[0].output_path
  source_code_hash = data.archive_file.s3_ingest_lambda[0].output_base64sha256
  tags             = var.tags

  environment {
    variables = {
      AWS_VECTOR_BUCKET_NAME        = var.vector_bucket_name
      AWS_VECTOR_INDEX_NAME         = var.index_name
      AWS_BEDROCK_EMBED_MODEL_ID    = var.bedrock_embedding_model_id
      S3_INGEST_SOURCE_PREFIX       = local.source_documents_prefix != "" ? "${local.source_documents_prefix}/" : ""
      S3_INGEST_MANIFEST_PREFIX     = local.source_manifest_prefix != "" ? "${local.source_manifest_prefix}/" : ""
      S3_INGEST_SUFFIXES            = join(",", var.source_documents_suffixes)
      S3_INGEST_CHUNK_TARGET_CHARS  = tostring(var.s3_ingest_chunk_target_chars)
      S3_INGEST_CHUNK_OVERLAP_CHARS = tostring(var.s3_ingest_chunk_overlap_chars)
    }
  }

  depends_on = [
    aws_cloudwatch_log_group.s3_ingest_lambda,
  ]
}

resource "aws_lambda_permission" "allow_source_documents_bucket" {
  count = var.enable_s3_ingest_lambda && var.manage_source_documents_notifications ? 1 : 0

  statement_id  = "AllowExecutionFromS3DocumentsBucket"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.s3_ingest[0].function_name
  principal     = "s3.amazonaws.com"
  source_arn    = local.source_documents_bucket_arn
}

resource "aws_s3_bucket_notification" "source_documents_lambda" {
  count = var.enable_s3_ingest_lambda && var.manage_source_documents_notifications ? 1 : 0

  bucket = var.source_documents_bucket_name

  lambda_function {
    lambda_function_arn = aws_lambda_function.s3_ingest[0].arn
    events = [
      "s3:ObjectCreated:*",
      "s3:ObjectRemoved:*",
    ]
    filter_prefix = local.source_documents_prefix != "" ? "${local.source_documents_prefix}/" : null
  }

  depends_on = [
    aws_lambda_permission.allow_source_documents_bucket,
  ]
}
