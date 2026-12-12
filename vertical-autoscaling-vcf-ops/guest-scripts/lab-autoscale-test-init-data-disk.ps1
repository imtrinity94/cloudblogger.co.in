$ErrorActionPreference = 'Stop'
# Test prep only: bring the first empty data disk online as [DRIVE_LETTER]: (NTFS, label Data).
# If the CD-ROM drive holds that letter, it is moved to Z: first.
$letter = '[DRIVE_LETTER]'
try {
    if (Get-Partition -DriveLetter $letter -ErrorAction SilentlyContinue) { Write-Output ('RESULT=0 ' + $letter + ': already exists'); exit 0 }
    $cd = Get-CimInstance -ClassName Win32_Volume -Filter ("DriveLetter='" + $letter + ":'") -ErrorAction Stop
    if ($cd -and $cd.DriveType -eq 5) { Set-CimInstance -InputObject $cd -Property @{ DriveLetter = 'Z:' } -ErrorAction Stop; Write-Output ('Moved CD-ROM from ' + $letter + ': to Z:') }
    Set-StorageSetting -NewDiskPolicy OnlineAll -ErrorAction Stop
    $disk = Get-Disk -ErrorAction Stop | Where-Object { -not $_.IsBoot -and -not $_.IsSystem -and (($_.PartitionStyle -eq 'RAW') -or (@(Get-Partition -DiskNumber $_.Number -ErrorAction SilentlyContinue | Where-Object { $_.Type -ne 'Reserved' }).Count -eq 0)) } | Sort-Object Number | Select-Object -First 1
    if (-not $disk) { throw 'No empty data disk found' }
    if ($disk.IsOffline) { Set-Disk -Number $disk.Number -IsOffline $false -ErrorAction Stop }
    if ($disk.IsReadOnly) { Set-Disk -Number $disk.Number -IsReadOnly $false -ErrorAction Stop }
    if ($disk.PartitionStyle -eq 'RAW') { Initialize-Disk -Number $disk.Number -PartitionStyle GPT -ErrorAction Stop }
    New-Partition -DiskNumber $disk.Number -DriveLetter $letter -UseMaximumSize -ErrorAction Stop | Format-Volume -FileSystem NTFS -NewFileSystemLabel 'Data' -Confirm:$false -ErrorAction Stop | Out-Null
    Write-Output ('RESULT=0 ' + $letter + ': created on disk ' + $disk.Number)
} catch {
    Write-Output ('RESULT=1 ' + $_.Exception.Message)
    exit 1
}
