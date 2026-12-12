$ErrorActionPreference = 'Stop'
$letter = '[DRIVE_LETTER]'
try {
    Update-HostStorageCache -ErrorAction Stop
    $max = (Get-PartitionSupportedSize -DriveLetter $letter -ErrorAction Stop).SizeMax
    $current = (Get-Partition -DriveLetter $letter -ErrorAction Stop).Size
    if ($max -gt $current) { Resize-Partition -DriveLetter $letter -Size $max -ErrorAction Stop }
    $newSizeGb = [math]::Round((Get-Partition -DriveLetter $letter -ErrorAction Stop).Size / 1GB, 1)
    Write-Output ('RESULT=0 SIZE_GB=' + $newSizeGb)
} catch {
    Write-Output ('RESULT=1 ' + $_.Exception.Message)
    exit 1
}
