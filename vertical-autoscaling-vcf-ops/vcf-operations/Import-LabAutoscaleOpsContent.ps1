<#
.SYNOPSIS
    Creates the vertical autoscaling symptom definitions, alert definitions and custom group in VCF Operations.

.DESCRIPTION
    Reads symptom-definitions.json, alert-definitions.json and custom-group.json from this folder and creates them
    through the VCF Operations Suite API. Symptoms are created first; alerts reference them by name, and the script
    swaps in the new symptom ids. Objects that already exist (same name) are skipped, so it is safe to run again.

    New alert definitions are not evaluated until they are enabled in the policy that applies to the VMs, so the
    script enables the four alerts in that policy (the default policy unless -PolicyName is given). At the end it
    prints the alert definition ids to paste into the alertWorkflowMap attribute of the LAB_Autoscale config element.

.PARAMETER OpsHost
    VCF Operations FQDN or IP, e.g. ops.vmw.lab

.PARAMETER Credential
    VCF Operations account allowed to create content. Prompted for if omitted.

.PARAMETER AuthSource
    Auth source name. 'local' for local accounts.

.PARAMETER PolicyName
    Policy to enable the alert definitions in. Default: the policy marked as default in VCF Operations.

.PARAMETER SkipCertificateCheck
    Lab only: accept a certificate this machine does not trust. Works in Windows PowerShell 5.1 and PowerShell 7.

.EXAMPLE
    ./Import-LabAutoscaleOpsContent.ps1 -OpsHost ops.vmw.lab -SkipCertificateCheck

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\Import-LabAutoscaleOpsContent.ps1 -OpsHost ops.vmw.lab -SkipCertificateCheck
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)] [string] $OpsHost,
    [pscredential] $Credential,
    [string] $AuthSource = 'local',
    [string] $PolicyName,
    [switch] $SkipCertificateCheck
)

$ErrorActionPreference = 'Stop'
if (-not $Credential) { $Credential = Get-Credential -Message "VCF Operations account for $OpsHost" }
$base = "https://$OpsHost/suite-api/api"
$common = @{ ContentType = 'application/json'; Headers = @{ Accept = 'application/json' } }
if ($PSVersionTable.PSVersion.Major -lt 6) {
    # Windows PowerShell 5.1: TLS 1.2 is not on by default, and there is no -SkipCertificateCheck
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    if ($SkipCertificateCheck) {
        if (-not ('LabTrustAllCerts' -as [type])) {
            Add-Type -TypeDefinition @'
using System.Net;
using System.Security.Cryptography.X509Certificates;
public class LabTrustAllCerts : ICertificatePolicy {
    public bool CheckValidationResult(ServicePoint sp, X509Certificate cert, WebRequest req, int problem) { return true; }
}
'@
        }
        [Net.ServicePointManager]::CertificatePolicy = New-Object LabTrustAllCerts
    }
} elseif ($SkipCertificateCheck) {
    $common.SkipCertificateCheck = $true
}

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
    $alertIds = [ordered]@{}
    foreach ($a in (Get-Content (Join-Path $PSScriptRoot 'alert-definitions.json') -Raw | ConvertFrom-Json).alerts) {
        $foundAlert = $existingAlerts | Where-Object { $_.name -eq $a.name } | Select-Object -First 1
        if ($foundAlert) { Write-Host "Alert exists: $($a.name)"; $alertIds[$a.name] = $foundAlert.id; continue }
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
        $createdAlert = Invoke-RestMethod @common -Method Post -Uri "$base/alertdefinitions" -Body ($body | ConvertTo-Json -Depth 12)
        Write-Host "Alert created: $($a.name)"
        $alertIds[$a.name] = $createdAlert.id
    }

    # Enable the alerts in the policy that applies to the VMs (new definitions are not evaluated until then)
    $policies = (Invoke-RestMethod @common -Method Get -Uri "$base/policies").policySummaries
    if ($PolicyName) { $policy = $policies | Where-Object { $_.name -eq $PolicyName } | Select-Object -First 1 }
    else { $policy = $policies | Where-Object { $_.defaultPolicy } | Select-Object -First 1 }
    if (-not $policy) { throw "Policy not found: $(if ($PolicyName) { $PolicyName } else { '<default policy>' })" }
    foreach ($name in $alertIds.Keys) {
        Invoke-RestMethod @common -Method Put -Uri "$base/alertdefinitions/$($alertIds[$name])/enable?policyId=$($policy.id)" | Out-Null
        Write-Host "Alert enabled in policy '$($policy.name)': $name"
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

    Write-Host ''
    Write-Host 'Alert definition ids (for LAB_Autoscale.alertWorkflowMap):'
    foreach ($name in $alertIds.Keys) { Write-Host "  $($alertIds[$name])  $name" }
} finally {
    Invoke-RestMethod @common -Method Post -Uri "$base/auth/token/release" | Out-Null
}
