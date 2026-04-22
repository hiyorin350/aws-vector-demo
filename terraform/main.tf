provider "aws" {
  region                  = var.aws_region
  profile                 = var.aws_profile != "" ? var.aws_profile : null
  skip_metadata_api_check = true
}

locals {
  vector_bucket_arn = "arn:${var.aws_partition}:s3vectors:${var.aws_region}:${var.aws_account_id}:bucket/${var.vector_bucket_name}"
  index_arn         = "${local.vector_bucket_arn}/index/${var.index_name}"
}

resource "aws_s3vectors_vector_bucket" "this" {
  count = var.create_vector_bucket ? 1 : 0

  vector_bucket_name = var.vector_bucket_name
  tags               = var.tags
}

resource "aws_s3vectors_index" "this" {
  vector_bucket_name = var.vector_bucket_name
  index_name         = var.index_name
  data_type          = "float32"
  dimension          = var.dimension
  distance_metric    = var.distance_metric
  tags               = var.tags

  dynamic "metadata_configuration" {
    for_each = length(var.non_filterable_metadata_keys) > 0 ? [1] : []

    content {
      non_filterable_metadata_keys = var.non_filterable_metadata_keys
    }
  }

  depends_on = [aws_s3vectors_vector_bucket.this]
}

data "aws_iam_policy_document" "app_runtime" {
  statement {
    sid = "ListIndexesInBucket"

    actions = [
      "s3vectors:ListIndexes",
    ]

    resources = [
      local.vector_bucket_arn,
    ]
  }

  statement {
    sid = "UseDemoIndex"

    actions = [
      "s3vectors:GetIndex",
      "s3vectors:GetVectors",
      "s3vectors:PutVectors",
      "s3vectors:QueryVectors",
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

resource "aws_iam_policy" "app_runtime" {
  name        = var.app_policy_name
  description = "Permissions for aws-vector-demo to call Bedrock embeddings and use one S3 Vectors index."
  policy      = data.aws_iam_policy_document.app_runtime.json
  tags        = var.tags
}
