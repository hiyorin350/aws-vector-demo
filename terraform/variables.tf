variable "aws_region" {
  description = "AWS region for S3 Vectors and Bedrock."
  type        = string
  default     = "ap-northeast-1"
}

variable "aws_partition" {
  description = "AWS partition for ARN construction."
  type        = string
  default     = "aws"
}

variable "aws_account_id" {
  description = "AWS account ID used for ARN construction."
  type        = string
  default     = "260583987295"
}

variable "aws_profile" {
  description = "Shared AWS profile name. Set empty string to rely on environment credentials."
  type        = string
  default     = "default"
}

variable "create_vector_bucket" {
  description = "Whether Terraform should create the S3 vector bucket. Set false when the bucket already exists."
  type        = bool
  default     = false
}

variable "vector_bucket_name" {
  description = "Name of the S3 vector bucket."
  type        = string
  default     = "demo-vector-bucket"
}

variable "index_name" {
  description = "Name of the S3 vector index."
  type        = string
  default     = "demo-vector-index-256"
}

variable "dimension" {
  description = "Embedding dimension used by the app. This demo is aligned to Titan Text Embeddings V2."
  type        = number
  default     = 256

  validation {
    condition     = contains([256, 512, 1024], var.dimension)
    error_message = "dimension must be one of 256, 512, or 1024 for this demo."
  }
}

variable "distance_metric" {
  description = "Distance metric for the vector index."
  type        = string
  default     = "cosine"

  validation {
    condition     = contains(["cosine", "euclidean"], var.distance_metric)
    error_message = "distance_metric must be either cosine or euclidean."
  }
}

variable "non_filterable_metadata_keys" {
  description = "Metadata keys stored but not used for filtering. source_text is a good default for demo text previews."
  type        = list(string)
  default     = ["source_text"]
}

variable "bedrock_embedding_model_id" {
  description = "Bedrock embedding model invoked by the app."
  type        = string
  default     = "amazon.titan-embed-text-v2:0"
}

variable "app_policy_name" {
  description = "IAM policy name for the app runtime."
  type        = string
  default     = "aws-vector-demo-app"
}

variable "tags" {
  description = "Common tags applied to created resources."
  type        = map(string)
  default = {
    Project = "aws-vector-demo"
  }
}

variable "enable_s3_ingest_lambda" {
  description = "Whether Terraform should create the S3 document ingestion Lambda."
  type        = bool
  default     = false
}

variable "source_documents_bucket_name" {
  description = "S3 bucket name that stores source documents for Lambda ingestion."
  type        = string
  default     = ""

  validation {
    condition     = !var.enable_s3_ingest_lambda || length(trim(var.source_documents_bucket_name)) > 0
    error_message = "source_documents_bucket_name must be set when enable_s3_ingest_lambda is true."
  }
}

variable "manage_source_documents_notifications" {
  description = "Whether Terraform should manage S3 event notifications on the source documents bucket."
  type        = bool
  default     = false
}

variable "source_documents_prefix" {
  description = "Optional S3 key prefix that the Lambda should ingest. Leave empty to ingest the whole bucket."
  type        = string
  default     = "documents/"
}

variable "source_documents_manifest_prefix" {
  description = "S3 key prefix used for manifest files that track vector keys per document."
  type        = string
  default     = "_vector-manifests/"

  validation {
    condition     = !var.enable_s3_ingest_lambda || length(trim(trim(var.source_documents_manifest_prefix), "/")) > 0
    error_message = "source_documents_manifest_prefix must not be empty when enable_s3_ingest_lambda is true."
  }
}

variable "source_documents_suffixes" {
  description = "File suffixes that the Lambda treats as text documents."
  type        = list(string)
  default     = [".txt", ".md", ".markdown", ".html", ".htm", ".csv", ".json"]
}

variable "s3_ingest_lambda_name" {
  description = "Lambda function name for S3 document ingestion."
  type        = string
  default     = "aws-vector-demo-s3-ingest"
}

variable "s3_ingest_lambda_timeout" {
  description = "Timeout in seconds for the S3 document ingestion Lambda."
  type        = number
  default     = 180
}

variable "s3_ingest_lambda_memory_size" {
  description = "Memory size in MB for the S3 document ingestion Lambda."
  type        = number
  default     = 1024
}

variable "s3_ingest_lambda_log_retention_days" {
  description = "CloudWatch Logs retention period for the S3 document ingestion Lambda."
  type        = number
  default     = 14
}

variable "s3_ingest_chunk_target_chars" {
  description = "Approximate chunk size in characters used by the S3 ingestion Lambda."
  type        = number
  default     = 600
}

variable "s3_ingest_chunk_overlap_chars" {
  description = "Chunk overlap in characters used by the S3 ingestion Lambda."
  type        = number
  default     = 100

  validation {
    condition     = var.s3_ingest_chunk_overlap_chars >= 0 && var.s3_ingest_chunk_overlap_chars < var.s3_ingest_chunk_target_chars
    error_message = "s3_ingest_chunk_overlap_chars must be zero or positive and smaller than s3_ingest_chunk_target_chars."
  }
}
