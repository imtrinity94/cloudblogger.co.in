# lab-shared-disk-guest.ps1
# Guest steps for the LAB multi-writer shared disk test (Windows Server).
# [LAB_MODES] is replaced by vRO with a comma-separated list of steps, run in order:
#   sanpolicy - new disks stay offline (stops this node auto-mounting the shared disk)
#   list      - show all disks (number, size, partition style, offline, read-only)
#   init      - bring the shared disk online and, if RAW, create GPT + NTFS volume S: (label SHARED)
#   online    - bring the shared disk online read-write and make sure it is S:
#   readonly  - set the shared disk read-only first, then bring it online as S: (no writes from this node)
#   refresh   - read-only node: take the disk offline and back online read-only to drop the NTFS cache (timed)
#   write     - append "<computer> wrote at <time>" to S:\mwd-test.txt
#   flush     - write the S: volume cache to disk (Write-VolumeCache)
#   read      - print S:\mwd-test.txt
#   offline   - take the shared disk offline (flushes and releases it for the other node)
# The shared disk is the only disk that is neither boot nor system disk.
# Last line is LAB_RESULT=0 on success, LAB_RESULT=1 on failure.

$ErrorActionPreference = 'Stop'
$modes = '[LAB_MODES]'.Split(',') | ForEach-Object { $_.Trim().ToLower() } | Where-Object { $_ }
$letter = 'S'
$testFile = 'S:\mwd-test.txt'

function Get-SharedDisk {
    Update-HostStorageCache
    Get-Disk | Where-Object { -not $_.IsBoot -and -not $_.IsSystem } | Select-Object -First 1
}

function Set-SharedLetter($disk) {
    $part = Get-Partition -DiskNumber $disk.Number | Where-Object { $_.Type -eq 'Basic' } | Select-Object -First 1
    if ($part -and $part.DriveLetter -ne $letter) {
        Set-Partition -DiskNumber $disk.Number -PartitionNumber $part.PartitionNumber -NewDriveLetter $letter
    }
}

try {
    foreach ($mode in $modes) {
        "== $mode on $env:COMPUTERNAME at " + (Get-Date -Format 'HH:mm:ss.fff')
        if ($mode -eq 'sanpolicy') {
            Set-StorageSetting -NewDiskPolicy OfflineAll
            continue
        }
        if ($mode -eq 'list') {
            Update-HostStorageCache
            Get-Disk | Select-Object Number, FriendlyName, @{n='SizeGB';e={[math]::Round($_.Size / 1GB)}}, PartitionStyle, IsOffline, IsReadOnly, IsBoot |
                Format-Table -AutoSize | Out-String -Width 200
            continue
        }
        $disk = Get-SharedDisk
        if (-not $disk) { throw 'Shared disk not found (no non-boot, non-system disk)' }
        switch ($mode) {
            'init' {
                if ($disk.IsOffline) { Set-Disk -Number $disk.Number -IsOffline $false }
                if ($disk.IsReadOnly) { Set-Disk -Number $disk.Number -IsReadOnly $false }
                $disk = Get-SharedDisk
                if ($disk.PartitionStyle -eq 'RAW') {
                    Initialize-Disk -Number $disk.Number -PartitionStyle GPT
                    New-Partition -DiskNumber $disk.Number -UseMaximumSize -DriveLetter $letter |
                        Format-Volume -FileSystem NTFS -NewFileSystemLabel 'SHARED' -Confirm:$false | Out-Null
                    'Disk initialised and formatted as S: (SHARED)'
                } else {
                    Set-SharedLetter $disk
                    'Disk already initialised'
                }
            }
            'online' {
                if ($disk.IsOffline) { Set-Disk -Number $disk.Number -IsOffline $false }
                if ($disk.IsReadOnly) { Set-Disk -Number $disk.Number -IsReadOnly $false }
                Set-SharedLetter (Get-SharedDisk)
            }
            'readonly' {
                Set-Disk -Number $disk.Number -IsReadOnly $true
                'Disk set read-only'
                if ((Get-SharedDisk).IsOffline) { Set-Disk -Number $disk.Number -IsOffline $false }
                'Disk online (read-only)'
                Set-SharedLetter (Get-SharedDisk)
            }
            'refresh' {
                $t = Measure-Command {
                    Set-Disk -Number $disk.Number -IsOffline $true
                    Set-Disk -Number $disk.Number -IsReadOnly $true
                    Set-Disk -Number $disk.Number -IsOffline $false
                    Set-SharedLetter (Get-SharedDisk)
                }
                'Refreshed (offline -> online read-only) in {0:N0} ms' -f $t.TotalMilliseconds
            }
            'write' {
                $line = '{0} wrote at {1}' -f $env:COMPUTERNAME, (Get-Date -Format o)
                Add-Content -Path $testFile -Value $line
                'Appended: ' + $line
            }
            'flush' {
                Write-VolumeCache -DriveLetter $letter
                'S: volume cache flushed to disk'
            }
            'read' {
                if (Test-Path $testFile) { Get-Content -Path $testFile } else { 'No test file yet' }
            }
            'offline' {
                if (-not $disk.IsOffline) { Set-Disk -Number $disk.Number -IsOffline $true }
                'Disk offline'
            }
            default { throw "Unknown step: $mode" }
        }
    }
    $d = Get-SharedDisk
    'Disk {0}: {1} GB, {2}, offline={3}, readonly={4}' -f $d.Number, [math]::Round($d.Size / 1GB), $d.PartitionStyle, $d.IsOffline, $d.IsReadOnly
    'LAB_RESULT=0'
} catch {
    'ERROR: ' + $_.Exception.Message
    'LAB_RESULT=1'
}
