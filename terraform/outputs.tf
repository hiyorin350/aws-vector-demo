output "vector_bucket_name" {
  description = "Configured S3 vector bucket name."
  value       = var.vector_bucket_name
}

output "vector_bucket_arn" {
  description = "ARN of the S3 vector bucket."
  value       = local.vector_bucket_arn
}

output "index_name" {
  description = "Configured S3 vector index name."
  value       = var.index_name
}

output "index_arn" {
  description = "ARN of the S3 vector index."
  value       = local.index_arn
}

output "bedrock_embedding_model_id" {
  description = "Bedrock model ID expected by the Next.js app."
  value       = var.bedrock_embedding_model_id
}

output "app_runtime_policy_arn" {
  description = "IAM policy ARN for the app runtime."
  value       = aws_iam_policy.app_runtime.arn
}

output "s3_ingest_lambda_name" {
  description = "Lambda function name for S3 document ingestion."
  value       = try(aws_lambda_function.s3_ingest[0].function_name, null)
}

output "s3_ingest_lambda_arn" {
  description = "Lambda function ARN for S3 document ingestion."
  value       = try(aws_lambda_function.s3_ingest[0].arn, null)
}
