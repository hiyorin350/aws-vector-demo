aws_region           = "ap-northeast-1"
aws_partition        = "aws"
aws_account_id       = "260583987295"
aws_profile          = "default"
create_vector_bucket = false

vector_bucket_name = "demo-vector-bucket"
index_name         = "demo-vector-index-256"
dimension          = 256
distance_metric    = "cosine"

non_filterable_metadata_keys = [
  "source_text",
]

app_policy_name = "aws-vector-demo-app"

tags = {
  Project = "aws-vector-demo"
  Env     = "dev"
}
