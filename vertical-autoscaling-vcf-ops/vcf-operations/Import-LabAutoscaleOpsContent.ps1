<#
.SYNOPSIS
    Creates the vertical autoscaling symptom definitions, alert definitions and custom group in VCF Operations.

.DESCRIPTION
    Reads symptom-definitions.json, alert-definitions.json and custom-group.json from this folder and creates them
    through the VCF Operations Suite API. Symptoms are created first; alerts reference them by name, and the script
    swaps in the new symptom ids. Objects that already exist (same name) are skipped, so it is safe to run again.

.PARAMETER OpsHost
    VCF Operations FQDN or IP, e.g. ops.vmw.lab

.PARAMETER Credential
    VCF Operations account allowed to create content. Prompted for if omitted.

.PARAMETER AuthSource
    Auth source name. 'local' for local accounts.

.PARAMETER SkipCertificateCheck
    Lab only: accept a self-signed certificate (PowerShell 7).

.EXAMPLE
    ./Import-LabAutoscaleOpsContent.ps1 -OpsHost ops.vmw.lab -SkipCertificateCheck
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)] [string] $OpsHost,
    [pscredential] $Credential,
    [string] $AuthSource = 'local',
    [switch] $SkipCertificateCheck
)

$ErrorActionPreference = 'Stop'
if (-not $Credential) { $Credential = Get-Credential -Message "VCF Operations account for $OpsHost" }
$base = "https://$OpsHost/suite-api/api"
$common = @{ ContentType = 'application/json'; Headers = @{ Accept = 'application/json' } }
if ($SkipCertificateCheck -and $PSVersionTable.PSVersion.Major -ge 7) { $common.SkipCertificateCheck = $true }

$auth = Invoke-RestMethod @common -Method Post -Uri "$base/auth/token/acquire" -Body (@{
    username = $Credential.UserName; password = $Credential.GetNetworkCredential().Password; authSource = $AuthSource
} | ConvertTo-Json)
$common.Headers.Authorization = "OpsToken $($auth.token)"

try {
    # Symptom definitions
    $existing = (Invoke-RestMethod @common -Method Get -Uri "$base/symptomdefinitions?adapterKind=VMWARE&resourceKind=VirtualMachine&pageSize=2000").symptomDefinitions
    $symptomIds = @{}
    foreach ($s in (Get-Content (Join-Path $PSScriptRoot 'symptom-definitions.json') -Raw | ConvertFrom-Json)) {
        $found = $existing | Where-Object { $_.name -eq $s.name } | Select-Object -First 1
        if ($found) {
            Write-Host "Symptom exists: $($s.name)"
            $symptomIds[$s.name] = $found.id
        } else {
            $created = Invoke-RestMethod @common -Method Post -Uri "$base/symptomdefinitions" -Body ($s | ConvertTo-Json -Depth 10)
            Write-Host "Symptom created: $($s.name)"
            $symptomIds[$s.name] = $created.id
        }
    }

    # Alert definitions
    $existingAlerts = (Invoke-RestMethod @common -Method Get -Uri "$base/alertdefinitions?adapterKind=VMWARE&resourceKind=VirtualMachine&pageSize=2000").alertDefinitions
    foreach ($a in (Get-Content (Join-Path $PSScriptRoot 'alert-definitions.json') -Raw | ConvertFrom-Json).alerts) {
        if ($existingAlerts | Where-Object { $_.name -eq $a.name }) { Write-Host "Alert exists: $($a.name)"; continue }
        $sets = @()
        foreach ($group in $a.allOf) {
            $sets += @{ type = 'SYMPTOM_SET'; relation = 'SELF'; symptomSetOperator = 'OR'; symptomDefinitionIds = @($group | ForEach-Object { $symptomIds[$_] }) }
        }
        $body = @{
            name = $a.name; description = $a.description; adapterKindKey = 'VMWARE'; resourceKindKey = 'VirtualMachine'
            waitCycles = 1; cancelCycles = 1; type = 15; subType = $a.subType
            states = @(@{
                severity = 'AUTO'
                'base-symptom-set' = @{ type = 'SYMPTOM_SET_COMPOSITE'; operator = 'AND'; 'symptom-sets' = $sets }
                impact = @{ impactType = 'BADGE'; detail = $a.impact }
            })
        }
        Invoke-RestMethod @common -Method Post -Uri "$base/alertdefinitions" -Body ($body | ConvertTo-Json -Depth 12) | Out-Null
        Write-Host "Alert created: $($a.name)"
    }

    # Custom group
    $group = Get-Content (Join-Path $PSScriptRoot 'custom-group.json') -Raw | ConvertFrom-Json
    $groups = (Invoke-RestMethod @common -Method Get -Uri "$base/resources/groups?pageSize=2000").groups
    if ($groups | Where-Object { $_.resourceKey.name -eq $group.resourceKey.name }) {
        Write-Host "Custom group exists: $($group.resourceKey.name)"
    } else {
        Invoke-RestMethod @common -Method Post -Uri "$base/resources/groups" -Body ($group | ConvertTo-Json -Depth 12) | Out-Null
        Write-Host "Custom group created: $($group.resourceKey.name)"
    }
} finally {
    Invoke-RestMethod @common -Method Post -Uri "$base/auth/token/release" | Out-Null
}
