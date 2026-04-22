# Terraform for `aws-vector-demo`

このディレクトリは、`aws-vector-demo` が使う AWS リソースを Terraform で定義するためのものです。

対象:

- S3 vector bucket
- 256 / 512 / 1024 次元の S3 vector index
- Next.js アプリが使う IAM policy
- S3 上の文章ファイルを取り込む Lambda

## 何が Terraform 化されるか

Terraform で管理するのは `AWS リソース` です。  
`テキストを embedding 化して投入・検索する実行処理` は引き続き Next.js 側で行います。

- Terraform:
  - `aws_s3vectors_vector_bucket`
  - `aws_s3vectors_index`
  - `aws_iam_policy`
  - `aws_lambda_function`
  - Lambda 実行ロール
  - 必要なら S3 bucket notification
- Next.js:
  - Bedrock で embedding 作成
  - S3 Vectors へ `PutVectors`
  - S3 Vectors へ `QueryVectors`

## 使い方

```bash
cd /Users/hiyori/aws-vector-demo/terraform
cp terraform.tfvars.example terraform.tfvars
tofu init
tofu plan
```

Terraform CLI を使う場合は `tofu` を `terraform` に置き換えてください。  
ただし、手元の `terraform` は古めなので、この環境では `tofu` の方が安定です。

## 既存 bucket を使う場合

`demo-vector-bucket` はすでに存在しているので、まずは `create_vector_bucket = false` のままで構いません。

```hcl
create_vector_bucket = false
vector_bucket_name   = "demo-vector-bucket"
index_name           = "demo-vector-index-256"
dimension            = 256
```

この状態では bucket は既存のものを使い、Terraform は index と IAM policy を管理します。

## S3 Ingest Lambda を使う場合

S3 上の文章ファイルを自動投入したい場合は、次を設定します。

```hcl
enable_s3_ingest_lambda      = true
source_documents_bucket_name = "your-source-documents-bucket"
source_documents_prefix      = "documents/"
```

Lambda は次の流れで動きます。

- `s3:ObjectCreated:*` で文書を取得
- テキストを chunk 化
- Bedrock で embedding 作成
- S3 Vectors に保存
- manifest を同じ bucket の `source_documents_manifest_prefix` 配下へ保存

`s3:ObjectRemoved:*` では manifest を読んで対応する vector を削除します。

注意:

- Lambda が標準で扱うのはテキスト系ファイルだけです
  - `.txt`, `.md`, `.markdown`, `.html`, `.htm`, `.csv`, `.json`
- `aws_s3_bucket_notification` は bucket 全体の通知設定を Terraform 管理に寄せます
- 既存 bucket で別の通知設定があるなら、まず `manage_source_documents_notifications = false` にして、通知は手動または別 IaC で管理した方が安全です

## 既存 index がもうある場合

`demo-vector-index-256` をすでに手で作っているなら、そのまま `apply` すると重複作成で失敗します。  
その場合は first apply の前に `import` が必要です。

Terraform 1.5+ / OpenTofu なら、resource 定義に対して import する運用にしてください。  
import の ID は provider の最新ドキュメントに合わせて確認してください。

## アプリとの対応

この Terraform は、今の Next.js アプリの前提に合わせています。

- Bedrock model: `amazon.titan-embed-text-v2:0`
- dimension: `256 / 512 / 1024` のみ
- default index: `demo-vector-index-256`

## 参考

- AWS CloudFormation S3 Vectors resources:
  - https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/AWS_S3Vectors.html
- AWS provider added S3 Vectors resources in v6.24.0:
  - https://github.com/hashicorp/terraform-provider-aws/releases
