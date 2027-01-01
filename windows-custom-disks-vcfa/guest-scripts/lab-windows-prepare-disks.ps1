# lab-windows-prepare-disks.ps1
# Resource element: LAB/Scripts/lab-windows-prepare-disks.ps1
# Extends C: and prepares the data disks of a Windows Server VM. Run as administrator, in the guest or
# through "Guest OS Script Engine" (scriptType = powershell). No inputs. Last line: LAB_RESULT=0.
# Log: C:\ProgramData\LAB\Logs\prepare-disks.log
# Keep this file plain ASCII.

$ErrorActionPreference = 'Stop'

$logDir  = 'C:\ProgramData\LAB\Logs'
$logFile = Join-Path $logDir 'prepare-disks.log'
if (-not (Test-Path $logDir)) { New-Item -Path $logDir -ItemType Directory -Force | Out-Null }

function Write-Log {
    param([string]$Message)
    $line = '{0} {1}' -f (Get-Date -Format 's'), $Message
    Add-Content -Path $logFile -Value $line
    Write-Output $line
}

# -------------------------------------------------------------- Disks
# Works out everything from what Windows reports; no disk or partition number is fixed here.
#   Boot disk : C: is extended when there is unallocated space at the end of its disk. A Recovery partition
#               behind C: is found by its type and moved to the end of the disk, so that C: can grow. That happens
#               only if Windows could first save its recovery tools to C:.
#   Data disks: from 0 to any number. Offline ones are brought online. Only disks without any partition get one
#               NTFS volume, on the next free drive letter, or under C:\DataDisks when the letters run out.
# Never touched: disks that hold partitions (only brought online), clustered disks, iSCSI and Fibre Channel disks.
# Anything unexpected is left as it is and logged as a WARNING. It never fails the deployment. Safe to run again.
# The Windows storage commands ignore $ErrorActionPreference, so make them stop on errors explicitly
foreach ($name in '*-Disk', '*-Partition*', 'Format-Volume', 'Update-HostStorageCache') { $PSDefaultParameterValues["${name}:ErrorAction"] = 'Stop' }
$diskBudgetSec = 240
$diskState     = @{ Warnings = 0 }
$diskClock     = [Diagnostics.Stopwatch]::StartNew()

function Write-DiskWarning([string]$Message) {
    $diskState.Warnings++
    Write-Log ('Disks: WARNING {0}' -f $Message)
}

function Test-RecoveryPartition($Partition) {
    # GPT type of a Windows Recovery partition, or MBR type 0x27
    return ($Partition.GptType -eq '{de94bba4-06d1-4d40-a16a-bfd50179d6ac}' -or $Partition.MbrType -eq 39)
}

function Expand-SystemDrive {
    $letter = $env:SystemDrive.Substring(0, 1)
    $cPart  = Get-Partition -DriveLetter $letter
    $disk   = Get-Disk -Number $cPart.DiskNumber
    $all    = @(Get-Partition -DiskNumber $disk.Number | Sort-Object -Property Offset)
    $last   = $all[-1]
    $after  = @($all | Where-Object { $_.Offset -gt $cPart.Offset })
    $tail   = $disk.Size - ($last.Offset + $last.Size)
    Write-Log ('Disks: boot disk {0:N1} GB, {1}: {2:N1} GB, unallocated at the end {3:N1} GB' -f ($disk.Size / 1GB), $letter, ($cPart.Size / 1GB), ($tail / 1GB))

    if ($tail -lt 1GB) {
        Write-Log ('Disks: nothing to extend on {0}:' -f $letter)
        return
    }

    if ($after.Count -eq 0) {
        Resize-Partition -DriveLetter $letter -Size (Get-PartitionSupportedSize -DriveLetter $letter).SizeMax
        Write-Log ('Disks: {0}: extended to {1:N1} GB' -f $letter, ((Get-Partition -DriveLetter $letter).Size / 1GB))
        return
    }

    # Every partition behind C: must be a small Recovery partition, otherwise hands off
    $other = @($after | Where-Object { -not (Test-RecoveryPartition $_) -or $_.Size -gt 5GB })
    if ($other.Count -gt 0) {
        Write-DiskWarning ('{0}: not extended, partition {1} behind it is not a normal Recovery partition' -f $letter, $other[0].PartitionNumber)
        return
    }

    # Windows saves the recovery image to C: when the tools are switched off
    & cmd.exe /c 'reagentc.exe /disable >nul 2>&1'
    $image = Join-Path $env:windir 'System32\Recovery\Winre.wim'
    if (-not (Test-Path $image)) {
        & cmd.exe /c 'reagentc.exe /enable >nul 2>&1'
        Write-DiskWarning ('{0}: not extended, the recovery image could not be saved to {0}: first' -f $letter)
        return
    }

    try {
        # New Recovery partition: as large as the old one, or the image plus 300 MB for updates
        $oldSize = ($after | Measure-Object -Property Size -Sum).Sum
        $newSize = [math]::Ceiling([math]::Max($oldSize, (Get-Item $image -Force).Length + 300MB) / 1MB) * 1MB
        if (($tail + $oldSize - $newSize) -lt 100MB) {
            Write-DiskWarning ('{0}: not extended, no room for the Recovery partition behind it' -f $letter)
            return
        }
        foreach ($part in $after) {
            Remove-Partition -DiskNumber $disk.Number -PartitionNumber $part.PartitionNumber -Confirm:$false
        }
        $max = (Get-PartitionSupportedSize -DriveLetter $letter).SizeMax
        Resize-Partition -DriveLetter $letter -Size ([math]::Floor(($max - $newSize) / 1MB) * 1MB)
        Write-Log ('Disks: {0}: extended to {1:N1} GB' -f $letter, ((Get-Partition -DriveLetter $letter).Size / 1GB))

        $new = New-Partition -DiskNumber $disk.Number -UseMaximumSize
        $new | Format-Volume -FileSystem NTFS -NewFileSystemLabel 'Recovery' -Confirm:$false | Out-Null
        # Only diskpart can set the Recovery type together with the flags that hide and protect the partition
        $commands = @(('select disk {0}' -f $disk.Number), ('select partition {0}' -f $new.PartitionNumber))
        if ($disk.PartitionStyle -eq 'GPT') {
            $commands += 'set id=de94bba4-06d1-4d40-a16a-bfd50179d6ac override', 'gpt attributes=0x8000000000000001'
        }
        else { $commands += 'set id=27 override' }
        $commands | & diskpart.exe | Out-Null
        Update-HostStorageCache
        $check = Get-Partition -DiskNumber $disk.Number | Where-Object { $_.Offset -eq $new.Offset }
        if (Test-RecoveryPartition $check) {
            Write-Log ('Disks: Recovery partition moved to the end of the disk ({0:N0} MB)' -f ($check.Size / 1MB))
        }
        else { Write-DiskWarning ('partition {0} could not be marked as a Recovery partition' -f $new.PartitionNumber) }
    }
    finally {
        & cmd.exe /c 'reagentc.exe /enable >nul 2>&1'
        if ($LASTEXITCODE -ne 0) { Write-DiskWarning ('recovery tools stay off, reagentc returned {0}' -f $LASTEXITCODE) }
        else {
            # The location has the form ...\harddisk0\partition4\Recovery\WindowsRE in every display language
            $info  = (& cmd.exe /c 'reagentc.exe /info 2>nul') -join ' '
            $where = [regex]::Match($info, 'harddisk(\d+)\\partition(\d+)')
            $toolsPartition = $null
            if ($where.Success) { $toolsPartition = Get-Partition -DiskNumber ([int]$where.Groups[1].Value) -PartitionNumber ([int]$where.Groups[2].Value) -ErrorAction SilentlyContinue }
            if ($toolsPartition -and (Test-RecoveryPartition $toolsPartition)) { Write-Log 'Disks: recovery tools are on and run from the Recovery partition' }
            else { Write-DiskWarning 'recovery tools are on, but do not run from the Recovery partition' }
        }
    }
}

function Get-FreeDriveLetter {
    $used = @(Get-CimInstance -ClassName Win32_LogicalDisk | ForEach-Object { $_.DeviceID.Substring(0, 1) })
    $used += @(Get-Partition | Where-Object { $_.DriveLetter } | ForEach-Object { [string]$_.DriveLetter })
    foreach ($code in 68..90) {
        $candidate = [string][char]$code
        if ($used -notcontains $candidate) { return $candidate }
    }
    return $null
}

function Initialize-DataDisk([int]$Number) {
    $disk = Get-Disk -Number $Number
    if ($disk.IsClustered -or $disk.BusType -eq 'iSCSI' -or $disk.BusType -eq 'Fibre Channel') {
        Write-Log ('Disks: disk {0} is shared storage ({1}), left alone' -f $Number, $disk.BusType)
        return
    }
    if ($disk.IsOffline) { Set-Disk -Number $Number -IsOffline $false }
    if ((Get-Disk -Number $Number).IsReadOnly) { Set-Disk -Number $Number -IsReadOnly $false }
    $disk = Get-Disk -Number $Number

    # The small Reserved partition that Windows adds to every GPT disk does not count
    $parts = @(Get-Partition -DiskNumber $Number -ErrorAction SilentlyContinue | Where-Object { $_.Type -ne 'Reserved' })
    if ($parts.Count -gt 0) {
        $unformatted = @($parts | Get-Volume -ErrorAction SilentlyContinue | Where-Object { -not $_.FileSystem })
        if ($unformatted.Count -gt 0) { Write-DiskWarning ('disk {0} has a partition without a readable file system, please check it' -f $Number) }
        Write-Log ('Disks: disk {0} ({1:N0} GB) already has partitions, online and not formatted' -f $Number, ($disk.Size / 1GB))
        return
    }

    if ($disk.PartitionStyle -eq 'RAW') { Initialize-Disk -Number $Number -PartitionStyle GPT }
    $part = New-Partition -DiskNumber $Number -UseMaximumSize
    $format = @{ FileSystem = 'NTFS'; NewFileSystemLabel = ('Data{0}' -f $Number); Confirm = $false }
    if ($disk.Size -gt 15TB) { $format.AllocationUnitSize = 65536 }
    $part | Format-Volume @format | Out-Null

    # Path last, so that Windows does not ask to format the disk in an open session
    $letter = Get-FreeDriveLetter
    if ($letter) {
        $path = '{0}:\' -f $letter
    }
    else {
        $path = '{0}\DataDisks\Disk{1:D3}' -f $env:SystemDrive, $Number
        if (-not (Test-Path $path)) { New-Item -Path $path -ItemType Directory -Force | Out-Null }
    }
    $part | Add-PartitionAccessPath -AccessPath $path
    Write-Log ('Disks: disk {0} ({1:N0} GB) formatted NTFS as {2}' -f $Number, ($disk.Size / 1GB), $path)
}

try {
    Update-HostStorageCache
    Expand-SystemDrive
}
catch { Write-DiskWarning ('boot disk: {0}' -f $_.Exception.Message) }

try {
    $dataDisks = @(Get-Disk | Where-Object { -not $_.IsBoot -and -not $_.IsSystem } | Sort-Object -Property Number)
    Write-Log ('Disks: {0} data disks found' -f $dataDisks.Count)
    $handled = 0
    foreach ($item in $dataDisks) {
        if ($diskClock.Elapsed.TotalSeconds -gt $diskBudgetSec) {
            Write-DiskWarning ('time limit reached, {0} disks left. Run the script again to finish them' -f ($dataDisks.Count - $handled))
            break
        }
        try { Initialize-DataDisk -Number $item.Number }
        catch { Write-DiskWarning ('disk {0}: {1}' -f $item.Number, $_.Exception.Message) }
        $handled++
    }
}
catch { Write-DiskWarning ('data disks: {0}' -f $_.Exception.Message) }
Write-Log ('Disks: finished in {0:N0} s with {1} warnings' -f $diskClock.Elapsed.TotalSeconds, $diskState.Warnings)

Write-Output 'LAB_RESULT=0'
