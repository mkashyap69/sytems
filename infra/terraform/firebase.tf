# Firebase = Auth + Hosting, added on top of the same GCP project.
#
# Sign-in providers (Anonymous, Email link) are NOT set here. The Terraform resources for them
# belong to Identity Platform, the paid upgrade of Firebase Auth. We stay on plain Firebase Auth,
# so you switch them on in the console. See docs/08-gcp-setup.md.

resource "google_firebase_project" "this" {
  provider = google-beta
  project  = var.project_id

  depends_on = [google_project_service.apis]
}

resource "google_firebase_web_app" "web" {
  provider        = google-beta
  project         = var.project_id
  display_name    = "Stackopolis web"
  deletion_policy = "DELETE"

  depends_on = [google_firebase_project.this]
}

# The public config the web app needs (these values are not secrets; they ship in the JS bundle).
data "google_firebase_web_app_config" "web" {
  provider   = google-beta
  project    = var.project_id
  web_app_id = google_firebase_web_app.web.app_id
}

resource "google_firebase_hosting_site" "web" {
  provider = google-beta
  project  = var.project_id
  site_id  = local.hosting_site_id
  app_id   = google_firebase_web_app.web.app_id

  depends_on = [google_firebase_project.this]
}
