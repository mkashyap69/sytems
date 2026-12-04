terraform {
  required_version = ">= 1.6"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    # Most Firebase resources live in the google-beta provider.
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # Remote state in the bucket made by infra/bootstrap/bootstrap.sh.
  # The bucket name is not written here; pass it at init time:
  #   terraform init -backend-config="bucket=<project-id>-tfstate"
  backend "gcs" {
    prefix = "stackopolis"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region

  # Bill API quota to our project instead of the gcloud client's project.
  # Needed for the Firebase APIs when running as a user.
  user_project_override = true
  billing_project       = var.project_id
}

provider "google-beta" {
  project = var.project_id
  region  = var.region

  user_project_override = true
  billing_project       = var.project_id
}
