# A GCP project starts with almost every API switched off. Each service below must be enabled
# before its resources can be created.

locals {
  apis = [
    "serviceusage.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com", # lets a service account hand out short-lived tokens
    "sts.googleapis.com",            # Security Token Service: Workload Identity Federation
    "run.googleapis.com",
    "sqladmin.googleapis.com",
    "secretmanager.googleapis.com",
    "artifactregistry.googleapis.com",
    "cloudscheduler.googleapis.com",
    "firebase.googleapis.com",
    "firebasehosting.googleapis.com",
    "identitytoolkit.googleapis.com", # the API behind Firebase Authentication
  ]
}

resource "google_project_service" "apis" {
  for_each = toset(local.apis)

  service = each.value

  # Destroying this stack should not switch APIs off underneath other things in the project.
  disable_on_destroy = false
}
