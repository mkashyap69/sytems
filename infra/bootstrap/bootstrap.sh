#!/usr/bin/env bash
# One-time setup, run by you with your own gcloud login (gcloud auth login).
# Creates the Cloud Storage bucket that holds Terraform's state file, and turns on the
# two APIs Terraform itself needs before it can turn on everything else.
#
# Usage: PROJECT_ID=my-project REGION=us-central1 ./bootstrap.sh
# Safe to run twice: each step checks whether it is already done.
set -euo pipefail

: "${PROJECT_ID:?Set PROJECT_ID to your GCP project id}"
REGION="${REGION:-us-central1}"
BUCKET="${BUCKET:-${PROJECT_ID}-tfstate}"

echo "Enabling the APIs Terraform needs to manage the project..."
gcloud services enable \
  cloudresourcemanager.googleapis.com \
  serviceusage.googleapis.com \
  iam.googleapis.com \
  --project "$PROJECT_ID"

if gcloud storage buckets describe "gs://${BUCKET}" --project "$PROJECT_ID" >/dev/null 2>&1; then
  echo "Bucket gs://${BUCKET} already exists."
else
  echo "Creating bucket gs://${BUCKET} ..."
  # Uniform access = IAM only (no per-object ACLs). Public access prevention = can never be made public.
  gcloud storage buckets create "gs://${BUCKET}" \
    --project "$PROJECT_ID" \
    --location "$REGION" \
    --uniform-bucket-level-access \
    --public-access-prevention
fi

echo "Turning on object versioning (lets you recover an older state file)..."
gcloud storage buckets update "gs://${BUCKET}" --versioning

echo
echo "Done. Next, from infra/terraform:"
echo "  terraform init -backend-config=\"bucket=${BUCKET}\""
