import {
    appUser,
    BACKEND_INTERNAL,
    DIR,
    dockerfiles,
    frontendInternalPort,
    sourceHash,
    tfvarsFiles
} from './terraform-shared.js'

/**
 * Terraform voor de cloud: Google Cloud en AWS. Dezelfde onderdelen als bij Docker (frontend, backend, database), maar
 * de images worden hier gebouwd (met Docker op je pc) en naar het register van de cloud gepusht:
 * - Google Cloud: Artifact Registry, Cloud Run (frontend en backend) en Cloud SQL (PostgreSQL).
 * - AWS: ECR, App Runner (frontend en backend) en RDS (PostgreSQL), in de standaard-VPC.
 * Elke dienst krijgt een https-adres van de cloud. De backend migreert de database bij het starten, net als bij Docker.
 */

/** Een tag uit de code: verandert ze, dan komt er een nieuw image en een nieuwe versie van de dienst. */
const imageTag = (dir, frontend) => `substr(${sourceHash(dir, frontend)}, 0, 12)`

/** Images voor de cloud: voor linux/amd64 (ook op een Mac met Apple-chip), en gepusht naar het register. */
const imageTf = ({ part, name, frontend, buildArgs }) => `
resource "docker_image" "${part}" {
  name = "${name}:\${${imageTag(part, frontend)}}"
  build {
    context  = "\${path.module}/../${part}"
    platform = "linux/amd64"${
        buildArgs
            ? `
    build_args = {
      API_URL = ${buildArgs}
    }`
            : ''
    }
  }
}

resource "docker_registry_image" "${part}" {
  name          = docker_image.${part}.name
  keep_remotely = true
  triggers = {
    image = docker_image.${part}.image_id
  }
}
`

const projectVariable = `variable "project" {
  description = "De naam van het project: zo heten de diensten, de images en de database"
  type        = string
}
`

const appPasswordVariable = database => `
variable "app_password" {
  description = "Het wachtwoord van de eigen gebruiker van de app (${appUser(database)})"
  type        = string
  sensitive   = true
}
`

/* ---------------------------------------------------------------- Google Cloud ---------------------------------- */

const googleVersions = `terraform {
  required_version = ">= 1.6"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.0"
    }
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 4.7"
    }
  }
}

provider "google" {
  project = var.gcp_project
  region  = var.gcp_region
}

# Docker bouwt de images op deze pc en pusht ze naar Artifact Registry, met je eigen Google-login.
data "google_client_config" "this" {}

provider "docker" {
  registry_auth {
    address  = "\${var.gcp_region}-docker.pkg.dev"
    username = "oauth2accesstoken"
    password = data.google_client_config.this.access_token
  }
}
`

const googleVariables = ({ database }) =>
    `${projectVariable}
variable "gcp_project" {
  description = "Het id van je project bij Google Cloud (niet de naam)"
  type        = string
}

variable "gcp_region" {
  description = "De regio, bv. europe-west1 (België)"
  type        = string
  default     = "europe-west1"
}
${database ? appPasswordVariable(database) : ''}`

const googleSql = database => `
# PostgreSQL bij Cloud SQL: de kleinste machine. De app gebruikt een eigen gebruiker (${appUser(database)}).
resource "google_sql_database_instance" "db" {
  name                = "\${var.project}-db"
  database_version    = "POSTGRES_17"
  region              = var.gcp_region
  deletion_protection = false

  settings {
    edition = "ENTERPRISE"
    tier    = "db-f1-micro"
  }

  depends_on = [google_project_service.apis]
}

resource "google_sql_database" "app" {
  name     = "${database.name}"
  instance = google_sql_database_instance.db.name
}

resource "google_sql_user" "app" {
  name     = "${appUser(database)}"
  instance = google_sql_database_instance.db.name
  password = var.app_password
}

# De backend mag (via de socket van Cloud Run) met Cloud SQL verbinden
resource "google_project_iam_member" "sql_client" {
  project = var.gcp_project
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:\${google_service_account.run.email}"
}
`

/** Een dienst bij Cloud Run die iedereen mag openen. */
const cloudRunTf = ({ part, port, env = [], database }) => `
resource "google_cloud_run_v2_service" "${part}" {
  name                = "\${var.project}-${part}"
  location            = var.gcp_region
  deletion_protection = false
  ingress             = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.run.email

    containers {
      image = "\${docker_registry_image.${part}.name}@\${docker_registry_image.${part}.sha256_digest}"

      ports {
        container_port = ${port}
      }
${env
    .map(
        ([name, value]) => `
      env {
        name  = "${name}"
        value = ${value}
      }
`
    )
    .join('')}${
        database
            ? `
      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }
    }

    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.db.connection_name]
      }
    }
  }

  depends_on = [google_project_iam_member.sql_client, google_sql_database.app, google_sql_user.app]
}
`
            : `    }
  }
}
`
    }
resource "google_cloud_run_v2_service_iam_member" "${part}_public" {
  name     = google_cloud_run_v2_service.${part}.name
  location = var.gcp_region
  role     = "roles/run.invoker"
  member   = "allUsers"
}
`

const googleMain = ({ frontend, backend, database }) => {
    const apis = ['run.googleapis.com', 'artifactregistry.googleapis.com', 'iam.googleapis.com']
    if (database) apis.push('sqladmin.googleapis.com')
    return `# Aangemaakt door de ProjectX CLI: Google Cloud (Cloud Run${database ? ', Cloud SQL' : ''} en Artifact Registry).

data "google_project" "this" {}

locals {
  registry = "\${var.gcp_region}-docker.pkg.dev/\${var.gcp_project}/\${google_artifact_registry_repository.app.repository_id}"
  # Het adres van een dienst bij Cloud Run ligt vast: https://<naam>-<projectnummer>.<regio>.run.app
  frontend_url = "https://\${var.project}-frontend-\${data.google_project.this.number}.\${var.gcp_region}.run.app"
}

resource "google_project_service" "apis" {
  for_each           = toset([${apis.map(api => `"${api}"`).join(', ')}])
  service            = each.value
  disable_on_destroy = false
}

resource "google_artifact_registry_repository" "app" {
  location      = var.gcp_region
  repository_id = var.project
  format        = "DOCKER"
  depends_on    = [google_project_service.apis]
}

# Een eigen account voor de diensten (alleen wat ze nodig hebben)
resource "google_service_account" "run" {
  account_id   = "\${substr(var.project, 0, 25)}-run"
  display_name = "\${var.project} (Cloud Run)"
  depends_on   = [google_project_service.apis]
}
${database ? googleSql(database) : ''}${
        backend
            ? `
# De backend${database ? ': migreert de database bij het starten' : ''}
${imageTf({ part: 'backend', name: '${local.registry}/backend' })}${cloudRunTf({
                  part: 'backend',
                  port: BACKEND_INTERNAL,
                  database,
                  env: [
                      ['FRONTEND_URL', 'local.frontend_url'],
                      ...(database
                          ? [
                                [
                                    'DATABASE_URL',
                                    `"postgres://${appUser(database)}:\${var.app_password}@/${database.name}?host=/cloudsql/\${google_sql_database_instance.db.connection_name}"`
                                ]
                            ]
                          : [])
                  ]
              })}`
            : ''
    }${
        frontend
            ? `
# De frontend${backend ? ': het adres van de backend gaat mee bij het bouwen' : ''}
${imageTf({
    part: 'frontend',
    name: '${local.registry}/frontend',
    frontend,
    buildArgs: backend ? 'google_cloud_run_v2_service.backend.uri' : null
})}${cloudRunTf({ part: 'frontend', port: frontendInternalPort(frontend) })}`
            : ''
    }`
}

const cloudOutputs = ({ frontend, backend }, { frontendValue, backendValue, extra = '' }) =>
    [
        frontend &&
            `output "frontend_url" {
  description = "De frontend"
  value       = ${frontendValue}
}
`,
        backend &&
            `output "backend_url" {
  description = "De backend (gezond? /api/health)"
  value       = ${backendValue}
}
`,
        extra
    ]
        .filter(Boolean)
        .join('\n') || '# Nog niets om te tonen: de CLI vult dit aan zodra er een onderdeel is.\n'

const GOOGLE_README = `# Terraform (Google Cloud)

Aangemaakt door de ProjectX CLI (\`projectx terraform google\`). De frontend en de backend draaien bij Cloud Run, de
database bij Cloud SQL (PostgreSQL). De images worden met Docker op je pc gebouwd en naar Artifact Registry gepusht.

Eén keer:

1. Installeer de [Google Cloud CLI](https://cloud.google.com/sdk/docs/install) en meld je aan:
   \`gcloud auth application-default login\`
2. Zet het id van je Google Cloud-project in \`terraform.tfvars\` (\`gcp_project\`). Facturatie moet aan staan.

Daarna:

\`\`\`
cd terraform
terraform init
terraform apply
\`\`\`

- Docker moet draaien (voor het bouwen van de images).
- Na een wijziging in de code bouwt \`terraform apply\` nieuwe images en zet hij een nieuwe versie online.
- Alles weer weg: \`terraform destroy\` (ook de database).
- Naar een ander doel: \`projectx terraform docker\`, \`aws\` of \`azure\`.
`

export const google = {
    id: 'google',
    label: 'Google Cloud',
    description: 'Cloud Run, Cloud SQL en Artifact Registry',
    files: ({ project, frontend, frontendAnswers, backend, database, keep = {} }) => {
        const parts = { frontend, backend, database }
        return {
            [`${DIR}/versions.tf`]: googleVersions,
            [`${DIR}/variables.tf`]: googleVariables(parts),
            [`${DIR}/main.tf`]: googleMain(parts),
            [`${DIR}/outputs.tf`]: cloudOutputs(parts, {
                frontendValue: 'google_cloud_run_v2_service.frontend.uri',
                backendValue: 'google_cloud_run_v2_service.backend.uri'
            }),
            [`${DIR}/README.md`]: GOOGLE_README,
            ...tfvarsFiles({
                comment: 'Vul gcp_project in: het id van je project bij Google Cloud.',
                keep,
                fields: [
                    { key: 'project', value: project, example: project },
                    { key: 'gcp_project', example: 'JOUW-PROJECT-ID' },
                    { key: 'gcp_region', example: 'europe-west1' },
                    ...(database ? [{ key: 'app_password', secret: true }] : [])
                ]
            }),
            ...dockerfiles({ frontend, frontendAnswers, backend, database })
        }
    },
    next: () => [
        'Eén keer: gcloud auth application-default login',
        'Vul in terraform/terraform.tfvars gcp_project in (het id van je project bij Google Cloud)'
    ]
}

/* ---------------------------------------------------------------- AWS ------------------------------------------- */

const awsVersions = `terraform {
  required_version = ">= 1.6"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 4.7"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

# Docker bouwt de images op deze pc en pusht ze naar ECR, met je eigen AWS-login.
data "aws_ecr_authorization_token" "this" {}

provider "docker" {
  registry_auth {
    address  = trimprefix(data.aws_ecr_authorization_token.this.proxy_endpoint, "https://")
    username = data.aws_ecr_authorization_token.this.user_name
    password = data.aws_ecr_authorization_token.this.password
  }
}
`

const awsVariables = ({ backend, database }) =>
    `${projectVariable}
variable "aws_region" {
  description = "De regio, bv. eu-west-1 (Ierland) of eu-central-1 (Frankfurt)"
  type        = string
  default     = "eu-west-1"
}
${
    backend
        ? `
variable "frontend_url" {
  description = "Het adres van de frontend (voor CORS in de backend). Na de eerste apply: de output frontend_url."
  type        = string
  default     = ""
}
`
        : ''
}${database ? appPasswordVariable(database) : ''}`

const awsDatabase = database => `
# PostgreSQL bij RDS, in de standaard-VPC en niet publiek. De backend komt erbij via een VPC-connector.
data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
}

resource "aws_security_group" "connector" {
  name   = "\${var.project}-apprunner"
  vpc_id = data.aws_vpc.default.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "db" {
  name   = "\${var.project}-db"
  vpc_id = data.aws_vpc.default.id

  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.connector.id]
  }
}

# De database is alleen voor deze app: de app is hier de eigenaar (${appUser(database)}).
resource "aws_db_instance" "db" {
  identifier             = "\${var.project}-db"
  engine                 = "postgres"
  engine_version         = "17"
  instance_class         = "db.t4g.micro"
  allocated_storage      = 20
  db_name                = "${database.name}"
  username               = "${appUser(database)}"
  password               = var.app_password
  vpc_security_group_ids = [aws_security_group.db.id]
  publicly_accessible    = false
  skip_final_snapshot    = true
}

resource "aws_apprunner_vpc_connector" "app" {
  vpc_connector_name = "\${var.project}-vpc"
  subnets            = data.aws_subnets.default.ids
  security_groups    = [aws_security_group.connector.id]
}
`

/** Een dienst bij App Runner. */
const appRunnerTf = ({ part, port, env = [], database, healthPath }) => `
resource "aws_apprunner_service" "${part}" {
  service_name = "\${var.project}-${part}"

  source_configuration {
    auto_deployments_enabled = false

    authentication_configuration {
      access_role_arn = aws_iam_role.apprunner_ecr.arn
    }

    image_repository {
      image_identifier      = docker_registry_image.${part}.name
      image_repository_type = "ECR"

      image_configuration {
        port = "${port}"${
            env.length
                ? `
        runtime_environment_variables = {
${env.map(([name, value]) => `          ${name} = ${value}`).join('\n')}
        }`
                : ''
        }
      }
    }
  }
${
    healthPath
        ? `
  health_check_configuration {
    protocol = "HTTP"
    path     = "${healthPath}"
  }
`
        : ''
}${
    database
        ? `
  network_configuration {
    egress_configuration {
      egress_type       = "VPC"
      vpc_connector_arn = aws_apprunner_vpc_connector.app.arn
    }
  }
`
        : ''
}
  depends_on = [aws_iam_role_policy_attachment.apprunner_ecr]
}
`

const awsMain = ({ frontend, backend, database }) => {
    const repo = part => `
resource "aws_ecr_repository" "${part}" {
  name         = "\${var.project}/${part}"
  force_delete = true
}
`
    return `# Aangemaakt door de ProjectX CLI: AWS (App Runner${database ? ', RDS' : ''} en ECR).

# App Runner mag de images uit ECR halen
resource "aws_iam_role" "apprunner_ecr" {
  name = "\${var.project}-apprunner-ecr"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "build.apprunner.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "apprunner_ecr" {
  role       = aws_iam_role.apprunner_ecr.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSAppRunnerServicePolicyForECRAccess"
}
${database ? awsDatabase(database) : ''}${
        backend
            ? `
# De backend${database ? ': migreert de database bij het starten' : ''}
${repo('backend')}${imageTf({ part: 'backend', name: '${aws_ecr_repository.backend.repository_url}' })}${appRunnerTf({
                  part: 'backend',
                  port: BACKEND_INTERNAL,
                  database,
                  healthPath: '/api/health',
                  env: [
                      ['FRONTEND_URL', 'var.frontend_url'],
                      ...(database
                          ? [
                                [
                                    'DATABASE_URL',
                                    `"postgres://${appUser(database)}:\${var.app_password}@\${aws_db_instance.db.address}:5432/${database.name}?sslmode=no-verify"`
                                ]
                            ]
                          : [])
                  ]
              })}`
            : ''
    }${
        frontend
            ? `
# De frontend${backend ? ': het adres van de backend gaat mee bij het bouwen' : ''}
${repo('frontend')}${imageTf({
    part: 'frontend',
    name: '${aws_ecr_repository.frontend.repository_url}',
    frontend,
    buildArgs: backend ? '"https://${aws_apprunner_service.backend.service_url}"' : null
})}${appRunnerTf({ part: 'frontend', port: frontendInternalPort(frontend) })}`
            : ''
    }`
}

const AWS_README = `# Terraform (AWS)

Aangemaakt door de ProjectX CLI (\`projectx terraform aws\`). De frontend en de backend draaien bij App Runner, de
database bij RDS (PostgreSQL, niet publiek). De images worden met Docker op je pc gebouwd en naar ECR gepusht.

Eén keer: installeer de [AWS CLI](https://aws.amazon.com/cli/) en meld je aan (\`aws configure\` of \`aws sso login\`).

\`\`\`
cd terraform
terraform init
terraform apply
\`\`\`

Met een backend: App Runner kent het adres van de frontend pas na de eerste \`terraform apply\`. Zet dat adres (de
output \`frontend_url\`) in \`terraform.tfvars\` als \`frontend_url\` en voer \`terraform apply\` nog eens uit. Daarna
mag de frontend de backend aanspreken (CORS).

- Docker moet draaien (voor het bouwen van de images).
- De VPC-connector gebruikt de subnetten van de standaard-VPC. Geeft App Runner een fout over een zone, kies dan een
  andere regio.
- Na een wijziging in de code bouwt \`terraform apply\` nieuwe images en zet hij een nieuwe versie online.
- Alles weer weg: \`terraform destroy\` (ook de database).
- Naar een ander doel: \`projectx terraform docker\`, \`google\` of \`azure\`.
`

export const aws = {
    id: 'aws',
    label: 'AWS',
    description: 'App Runner, RDS en ECR',
    files: ({ project, frontend, frontendAnswers, backend, database, keep = {} }) => {
        const parts = { frontend, backend, database }
        return {
            [`${DIR}/versions.tf`]: awsVersions,
            [`${DIR}/variables.tf`]: awsVariables(parts),
            [`${DIR}/main.tf`]: awsMain(parts),
            [`${DIR}/outputs.tf`]: cloudOutputs(parts, {
                frontendValue: '"https://${aws_apprunner_service.frontend.service_url}"',
                backendValue: '"https://${aws_apprunner_service.backend.service_url}"',
                extra:
                    backend && frontend
                        ? `output "next_step" {
  description = "Wat er nog moet gebeuren"
  value       = var.frontend_url == "" ? "Zet frontend_url = \\"https://\${aws_apprunner_service.frontend.service_url}\\" in terraform.tfvars en voer terraform apply nog eens uit." : "Klaar."
}
`
                        : ''
            }),
            [`${DIR}/README.md`]: AWS_README,
            ...tfvarsFiles({
                comment: 'Met een backend: zet frontend_url na de eerste apply (zie README.md).',
                keep,
                fields: [
                    { key: 'project', value: project, example: project },
                    { key: 'aws_region', example: 'eu-west-1' },
                    ...(backend ? [{ key: 'frontend_url', example: '' }] : []),
                    ...(database ? [{ key: 'app_password', secret: true }] : [])
                ]
            }),
            ...dockerfiles({ frontend, frontendAnswers, backend, database })
        }
    },
    next: ({ backend }) => [
        'Eén keer: aws configure (of aws sso login)',
        ...(backend ? ['Na de eerste terraform apply: zet frontend_url in terraform/terraform.tfvars en voer apply nog eens uit'] : [])
    ]
}

/* ---------------------------------------------------------------- Azure ----------------------------------------- */

const azureVersions = `terraform {
  required_version = ">= 1.6"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 5.0"
    }
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 4.7"
    }
  }
}

provider "azurerm" {
  features {}
  subscription_id = var.azure_subscription
}

# Docker bouwt de images op deze pc en pusht ze naar Azure Container Registry.
provider "docker" {
  registry_auth {
    address  = azurerm_container_registry.app.login_server
    username = azurerm_container_registry.app.admin_username
    password = azurerm_container_registry.app.admin_password
  }
}
`

const azureVariables = ({ database }) =>
    `${projectVariable}
variable "azure_subscription" {
  description = "Het id van je Azure-abonnement (subscription)"
  type        = string
}

variable "azure_location" {
  description = "De regio, bv. westeurope (Nederland) of belgiumcentral (België)"
  type        = string
  default     = "westeurope"
}
${database ? appPasswordVariable(database) : ''}`

const azurePostgres = database => `
# PostgreSQL bij Azure (Flexible Server, de kleinste machine). Alleen diensten binnen Azure mogen erbij.
resource "azurerm_postgresql_flexible_server" "db" {
  name                          = "\${var.project}-db-\${local.suffix}"
  resource_group_name           = azurerm_resource_group.app.name
  location                      = azurerm_resource_group.app.location
  version                       = "17"
  administrator_login           = "${appUser(database)}"
  administrator_password        = var.app_password
  sku_name                      = "B_Standard_B1ms"
  storage_mb                    = 32768
  public_network_access_enabled = true

  lifecycle {
    ignore_changes = [zone]
  }
}

resource "azurerm_postgresql_flexible_server_database" "app" {
  name      = "${database.name}"
  server_id = azurerm_postgresql_flexible_server.db.id
  charset   = "UTF8"
  collation = "en_US.utf8"
}

resource "azurerm_postgresql_flexible_server_firewall_rule" "azure" {
  name             = "azure-diensten"
  server_id        = azurerm_postgresql_flexible_server.db.id
  start_ip_address = "0.0.0.0"
  end_ip_address   = "0.0.0.0"
}
`

/** Een Container App met een publiek https-adres. Geheimen (wachtwoorden) gaan als secret mee, niet als gewone env. */
const containerAppTf = ({ part, port, env = [], secrets = [] }) => `
resource "azurerm_container_app" "${part}" {
  name                         = "\${var.project}-${part}"
  container_app_environment_id = azurerm_container_app_environment.app.id
  resource_group_name          = azurerm_resource_group.app.name
  revision_mode                = "Single"

  registry {
    server               = azurerm_container_registry.app.login_server
    username             = azurerm_container_registry.app.admin_username
    password_secret_name = "registry-password"
  }

  secret {
    name  = "registry-password"
    value = azurerm_container_registry.app.admin_password
  }
${secrets
    .map(
        ([name, value]) => `
  secret {
    name  = "${name}"
    value = ${value}
  }
`
    )
    .join('')}
  ingress {
    external_enabled = true
    target_port      = ${port}

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  template {
    min_replicas = 0
    max_replicas = 2

    container {
      name   = "${part}"
      image  = docker_registry_image.${part}.name
      cpu    = 0.25
      memory = "0.5Gi"
${env
    .map(
        ([name, value, secret]) => `
      env {
        name ${secret ? '       ' : ' '}= "${name}"
        ${secret ? 'secret_name' : 'value'} = ${value}
      }
`
    )
    .join('')}    }
  }
}
`

const azureMain = ({ frontend, backend, database }) => `# Aangemaakt door de ProjectX CLI: Azure (Container Apps${database ? ', PostgreSQL Flexible Server' : ''} en Container Registry).

locals {
  # Namen van een registry en een databaseserver zijn wereldwijd uniek: een vast stukje uit je abonnement erachter
  suffix   = substr(sha1(var.azure_subscription), 0, 6)
  registry = "\${substr(replace(var.project, "-", ""), 0, 40)}\${local.suffix}"
  # Het adres van een Container App ligt vast: https://<naam>.<domein van de omgeving>
  frontend_url = "https://\${var.project}-frontend.\${azurerm_container_app_environment.app.default_domain}"
}

resource "azurerm_resource_group" "app" {
  name     = "\${var.project}-rg"
  location = var.azure_location
}

resource "azurerm_container_registry" "app" {
  name                = local.registry
  resource_group_name = azurerm_resource_group.app.name
  location            = azurerm_resource_group.app.location
  sku                 = "Basic"
  admin_enabled       = true
}

resource "azurerm_container_app_environment" "app" {
  name                = "\${var.project}-omgeving"
  resource_group_name = azurerm_resource_group.app.name
  location            = azurerm_resource_group.app.location
}
${database ? azurePostgres(database) : ''}${
    backend
        ? `
# De backend${database ? ': migreert de database bij het starten' : ''}
${imageTf({ part: 'backend', name: '${azurerm_container_registry.app.login_server}/backend' })}${containerAppTf({
              part: 'backend',
              port: BACKEND_INTERNAL,
              secrets: database
                  ? [
                        [
                            'database-url',
                            `"postgres://${appUser(database)}:\${var.app_password}@\${azurerm_postgresql_flexible_server.db.fqdn}:5432/${database.name}?sslmode=no-verify"`
                        ]
                    ]
                  : [],
              env: [
                  ['FRONTEND_URL', 'local.frontend_url'],
                  ...(database ? [['DATABASE_URL', '"database-url"', true]] : [])
              ]
          })}`
        : ''
}${
    frontend
        ? `
# De frontend${backend ? ': het adres van de backend gaat mee bij het bouwen' : ''}
${imageTf({
    part: 'frontend',
    name: '${azurerm_container_registry.app.login_server}/frontend',
    frontend,
    buildArgs: backend ? '"https://${azurerm_container_app.backend.ingress[0].fqdn}"' : null
})}${containerAppTf({ part: 'frontend', port: frontendInternalPort(frontend) })}`
        : ''
}`

const AZURE_README = `# Terraform (Azure)

Aangemaakt door de ProjectX CLI (\`projectx terraform azure\`). De frontend en de backend draaien als Container Apps,
de database bij Azure Database for PostgreSQL (Flexible Server). De images worden met Docker op je pc gebouwd en naar
Azure Container Registry gepusht.

Eén keer:

1. Installeer de [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli) en meld je aan: \`az login\`
2. Zet het id van je Azure-abonnement in \`terraform.tfvars\` (\`azure_subscription\`, zie \`az account show\`).

Daarna:

\`\`\`
cd terraform
terraform init
terraform apply
\`\`\`

- Docker moet draaien (voor het bouwen van de images).
- De database aanvaardt alleen verbindingen van diensten binnen Azure.
- Na een wijziging in de code bouwt \`terraform apply\` nieuwe images en zet hij een nieuwe versie online.
- Alles weer weg: \`terraform destroy\` (ook de database).
- Naar een ander doel: \`projectx terraform docker\`, \`google\` of \`aws\`.
`

export const azure = {
    id: 'azure',
    label: 'Azure',
    description: 'Container Apps, PostgreSQL Flexible Server en Container Registry',
    files: ({ project, frontend, frontendAnswers, backend, database, keep = {} }) => {
        const parts = { frontend, backend, database }
        return {
            [`${DIR}/versions.tf`]: azureVersions,
            [`${DIR}/variables.tf`]: azureVariables(parts),
            [`${DIR}/main.tf`]: azureMain(parts),
            [`${DIR}/outputs.tf`]: cloudOutputs(parts, {
                frontendValue: '"https://${azurerm_container_app.frontend.ingress[0].fqdn}"',
                backendValue: '"https://${azurerm_container_app.backend.ingress[0].fqdn}"'
            }),
            [`${DIR}/README.md`]: AZURE_README,
            ...tfvarsFiles({
                comment: 'Vul azure_subscription in: het id van je Azure-abonnement (az account show).',
                keep,
                fields: [
                    { key: 'project', value: project, example: project },
                    { key: 'azure_subscription', example: 'JOUW-SUBSCRIPTION-ID' },
                    { key: 'azure_location', example: 'westeurope' },
                    ...(database ? [{ key: 'app_password', secret: true }] : [])
                ]
            }),
            ...dockerfiles({ frontend, frontendAnswers, backend, database })
        }
    },
    next: () => [
        'Eén keer: az login',
        'Vul in terraform/terraform.tfvars azure_subscription in (het id uit az account show)'
    ]
}
