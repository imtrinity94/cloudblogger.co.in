# lab-cloudbaseinit-template-prep.ps1
# Resource element: LAB/Scripts/lab-cloudbaseinit-template-prep.ps1
#
# Prepares a Windows Server 2022 builder VM to become the "Windows 2022 Cloudbase-Init" vSphere template
# for VCF Automation (VM Apps). Run by "Guest OS Script Engine" (scriptType = powershell),
# normally called mode by mode from the workflow "CloudBlogger - Windows - Build Cloudbase-Init Template".
# Guest OS Script Engine replaces these placeholders from scriptVariables:
#   LAB_MODE   check     = show OS, network and internet reachability
#              cbinit    = download Cloudbase-Init (stable x64 MSI) inside the guest, install it silently
#                          (Administrator, run as LocalSystem) and write cloudbase-init.conf and
#                          cloudbase-init-unattend.conf for VCF Automation (OvfService only)
#              guestprep = RDP on, firewall Public profile off, Defender real-time off, IE ESC off,
#                          execution policy Unrestricted
#              status    = print Cloudbase-Init service and config state
#              finalize  = stop Cloudbase-Init, clear its logs and plugin state and remove the MSI,
#                          so the VM is ready to shut down and convert to a template
# Last output line: LAB_RESULT=<0|1> plus LAB_* detail lines. Plain ASCII only, no "exit" on purpose.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$mode = '[LAB_MODE]'

$baseDir   = 'C:\ProgramData\LAB\Template'
$cbiDir    = 'C:\Program Files\Cloudbase Solutions\Cloudbase-Init'
$cbiMsiUrl = 'https://cloudbase.it/downloads/CloudbaseInitSetup_Stable_x64.msi'

New-Item -ItemType Directory -Force -Path $baseDir | Out-Null
$log = Join-Path $baseDir 'prep.log'
function Log($m) { $line = (Get-Date -Format s) + '  ' + $m; Add-Content -Path $log -Value $line; Write-Output $line }

$result = 1
try {
    switch ($mode) {

        'check' {
            $os = Get-CimInstance Win32_OperatingSystem
            Write-Output ('LAB_OS=' + $os.Caption + ' ' + $os.Version)
            Write-Output ('LAB_HOST=' + $env:COMPUTERNAME)
            Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -ne '127.0.0.1' } | ForEach-Object { Write-Output ('LAB_IP=' + $_.InterfaceAlias + ' ' + $_.IPAddress + '/' + $_.PrefixLength) }
            Write-Output ('LAB_DNS=' + ((Get-DnsClientServerAddress -AddressFamily IPv4 | Where-Object { $_.ServerAddresses }).ServerAddresses -join ','))
            foreach ($u in @($cbiMsiUrl)) {
                try {
                    $r = Invoke-WebRequest -Uri $u -Method Head -UseBasicParsing -MaximumRedirection 5 -TimeoutSec 30
                    Write-Output ('LAB_NET_OK=' + $u + ' ' + $r.StatusCode)
                } catch {
                    Write-Output ('LAB_NET_FAIL=' + $u + ' ' + $_.Exception.Message)
                }
            }
            $free = [Math]::Round((Get-PSDrive C).Free / 1GB, 1)
            Write-Output ('LAB_C_FREE_GB=' + $free)
            $result = 0
        }

        'cbinit' {
            $msi = Join-Path $baseDir 'CloudbaseInitSetup_Stable_x64.msi'
            if (-not (Test-Path (Join-Path $cbiDir 'Python\Scripts\cloudbase-init.exe'))) {
                Log ('Downloading ' + $cbiMsiUrl)
                Invoke-WebRequest -Uri $cbiMsiUrl -OutFile $msi -UseBasicParsing
                Log ('Installing Cloudbase-Init silently')
                $msiArgs = '/i "' + $msi + '" /qn /norestart /l*v "' + (Join-Path $baseDir 'cbinit-msi.log') + '" USERNAME="Administrator" RUN_SERVICE_AS_LOCAL_SYSTEM=1 LOGGINGSERIALPORTNAME=""'
                $p = Start-Process -FilePath msiexec.exe -ArgumentList $msiArgs -Wait -PassThru
                Log ('msiexec exit code ' + $p.ExitCode)
                if ($p.ExitCode -ne 0 -and $p.ExitCode -ne 3010) { throw ('Cloudbase-Init MSI failed with ' + $p.ExitCode) }
            } else {
                Log 'Cloudbase-Init already installed'
            }

            $conf = @'
[DEFAULT]
username=Administrator
groups=Administrators
inject_user_password=true
first_logon_behaviour=no
config_drive_raw_hhd=true
config_drive_cdrom=true
config_drive_vfat=true
bsdtar_path=C:\Program Files\Cloudbase Solutions\Cloudbase-Init\bin\bsdtar.exe
mtools_path=C:\Program Files\Cloudbase Solutions\Cloudbase-Init\bin\
verbose=true
debug=true
log_dir=C:\Program Files\Cloudbase Solutions\Cloudbase-Init\log\
log_file=cloudbase-init.log
default_log_levels=comtypes=INFO,suds=INFO,iso8601=WARN,requests=WARN
logging_serial_port_settings=
mtu_use_dhcp_config=true
ntp_use_dhcp_config=true
local_scripts_path=C:\Program Files\Cloudbase Solutions\Cloudbase-Init\LocalScripts\
check_latest_version=false
metadata_services=cloudbaseinit.metadata.services.ovfservice.OvfService
plugins=cloudbaseinit.plugins.windows.createuser.CreateUserPlugin,cloudbaseinit.plugins.common.setuserpassword.SetUserPasswordPlugin,cloudbaseinit.plugins.common.sshpublickeys.SetUserSSHPublicKeysPlugin,cloudbaseinit.plugins.common.userdata.UserDataPlugin,cloudbaseinit.plugins.common.localscripts.LocalScriptsPlugin
allow_reboot=true
stop_service_on_exit=false
'@
            $unattend = @'
[DEFAULT]
username=Administrator
groups=Administrators
inject_user_password=true
config_drive_raw_hhd=true
config_drive_cdrom=true
config_drive_vfat=true
bsdtar_path=C:\Program Files\Cloudbase Solutions\Cloudbase-Init\bin\bsdtar.exe
mtools_path=C:\Program Files\Cloudbase Solutions\Cloudbase-Init\bin\
verbose=true
debug=true
log_dir=C:\Program Files\Cloudbase Solutions\Cloudbase-Init\log\
log_file=cloudbase-init-unattend.log
default_log_levels=comtypes=INFO,suds=INFO,iso8601=WARN,requests=WARN
logging_serial_port_settings=
mtu_use_dhcp_config=true
ntp_use_dhcp_config=true
local_scripts_path=C:\Program Files\Cloudbase Solutions\Cloudbase-Init\LocalScripts\
check_latest_version=false
metadata_services=cloudbaseinit.metadata.services.ovfservice.OvfService
plugins=cloudbaseinit.plugins.common.mtu.MTUPlugin
allow_reboot=false
stop_service_on_exit=false
'@
            $confDir = Join-Path $cbiDir 'conf'
            if (Test-Path (Join-Path $confDir 'cloudbase-init.conf')) { Copy-Item (Join-Path $confDir 'cloudbase-init.conf') (Join-Path $baseDir 'cloudbase-init.conf.orig') -Force }
            if (Test-Path (Join-Path $confDir 'cloudbase-init-unattend.conf')) { Copy-Item (Join-Path $confDir 'cloudbase-init-unattend.conf') (Join-Path $baseDir 'cloudbase-init-unattend.conf.orig') -Force }
            [IO.File]::WriteAllText((Join-Path $confDir 'cloudbase-init.conf'), $conf, (New-Object Text.ASCIIEncoding))
            [IO.File]::WriteAllText((Join-Path $confDir 'cloudbase-init-unattend.conf'), $unattend, (New-Object Text.ASCIIEncoding))
            Log 'Wrote cloudbase-init.conf and cloudbase-init-unattend.conf (OvfService only)'

            Set-Service -Name cloudbase-init -StartupType Automatic
            Stop-Service -Name cloudbase-init -Force -ErrorAction SilentlyContinue
            $svc = Get-CimInstance Win32_Service -Filter "Name='cloudbase-init'"
            Write-Output ('LAB_CBI_SERVICE=' + $svc.State + ' ' + $svc.StartMode + ' ' + $svc.StartName)
            $ver = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object { $_.DisplayName -like 'Cloudbase-Init*' } | Select-Object -First 1)
            Write-Output ('LAB_CBI_VERSION=' + $ver.DisplayName + ' ' + $ver.DisplayVersion)
            $result = 0
        }

        'guestprep' {
            Set-ItemProperty -Path 'HKLM:\System\CurrentControlSet\Control\Terminal Server' -Name fDenyTSConnections -Value 0
            Enable-NetFirewallRule -DisplayGroup 'Remote Desktop' -ErrorAction SilentlyContinue
            Log 'RDP enabled'
            Set-NetFirewallProfile -Profile Public -Enabled False
            Log 'Firewall Public profile off'
            try { Set-MpPreference -DisableRealtimeMonitoring $true; Log 'Defender real-time protection off (may be reverted by Tamper Protection)' } catch { Log ('Defender: ' + $_.Exception.Message) }
            $esc = 'HKLM:\SOFTWARE\Microsoft\Active Setup\Installed Components'
            Set-ItemProperty -Path ($esc + '\{A509B1A7-37EF-4b3f-8CFC-4F3A74704073}') -Name IsInstalled -Value 0 -ErrorAction SilentlyContinue
            Set-ItemProperty -Path ($esc + '\{A509B1A8-37EF-4b3f-8CFC-4F3A74704073}') -Name IsInstalled -Value 0 -ErrorAction SilentlyContinue
            Log 'IE Enhanced Security Configuration off'
            Set-ExecutionPolicy -ExecutionPolicy Unrestricted -Scope LocalMachine -Force
            Log 'Execution policy Unrestricted (LocalMachine)'
            $result = 0
        }

        'status' {
            $svc = Get-CimInstance Win32_Service -Filter "Name='cloudbase-init'" -ErrorAction SilentlyContinue
            if ($svc) { Write-Output ('LAB_CBI_SERVICE=' + $svc.State + ' ' + $svc.StartMode + ' ' + $svc.StartName) } else { Write-Output 'LAB_CBI_SERVICE=missing' }
            $c = Join-Path $cbiDir 'conf\cloudbase-init.conf'
            if (Test-Path $c) { Write-Output ('LAB_CBI_METADATA=' + ((Select-String -Path $c -Pattern '^metadata_services=').Line)) }
            Write-Output ('LAB_C_FREE_GB=' + [Math]::Round((Get-PSDrive C).Free / 1GB, 1))
            $result = 0
        }

        'finalize' {
            Stop-Service -Name cloudbase-init -Force -ErrorAction SilentlyContinue
            Set-Service -Name cloudbase-init -StartupType Automatic
            Remove-Item -Path (Join-Path $cbiDir 'log\*') -Force -Recurse -ErrorAction SilentlyContinue
            Remove-Item -Path 'HKLM:\SOFTWARE\Cloudbase Solutions\Cloudbase-Init\*' -Recurse -Force -ErrorAction SilentlyContinue
            Remove-Item -Path (Join-Path $baseDir '*.msi') -Force -ErrorAction SilentlyContinue
            # Guest temp folders are left alone: the Consolidated wrapper keeps its script and output file there
            Log 'Finalized: Cloudbase-Init stopped (Automatic), logs and plugin state cleared'
            $result = 0
        }

        default { Write-Output ('Unknown LAB_MODE: ' + $mode) }
    }
} catch {
    Log ('ERROR ' + $_.Exception.Message)
}
Write-Output ('LAB_RESULT=' + $result)
