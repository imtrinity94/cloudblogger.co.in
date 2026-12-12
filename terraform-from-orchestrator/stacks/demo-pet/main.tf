terraform {
  required_version = ">= 1.11.0"
  required_providers {
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

variable "prefix" {
  description = "Prefix for the generated name"
  type        = string
  default     = "vro"
}

variable "name_length" {
  description = "Number of words in the generated name"
  type        = number
  default     = 2
}

variable "api_token" {
  description = "Example secret: only its length is shown"
  type        = string
  default     = ""
  sensitive   = true
}

resource "random_pet" "server" {
  prefix = var.prefix
  length = var.name_length
}

output "server_name" {
  value = random_pet.server.id
}

output "token_length" {
  # length() of a sensitive value is sensitive too; nonsensitive() is fine here
  # because the length tells nothing about the token itself
  value = nonsensitive(length(var.api_token))
}
