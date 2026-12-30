$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$env:TUVI_BIND_HOST = '127.0.0.1'
$env:PORT = '3456'
$url = 'http://127.0.0.1:3456'
if (!(Get-NetTCPConnection -LocalPort 3456 -State Listen -ErrorAction SilentlyContinue)) {
    $web = Start-Process node.exe -ArgumentList '--import tsx src/server.ts' -WindowStyle Hidden -PassThru
    for ($i=0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        if ($web.HasExited) { throw 'Web failed. Check npm start.' }
        try { Invoke-RestMethod "$url/api/status" | Out-Null; break } catch {}
    }
}
if ((Invoke-WebRequest "$url/overlay" -UseBasicParsing).Content -notmatch 'playReading') { throw 'Unexpected web app on port 3456' }
$basic = "$env:APPDATA\obs-studio\basic"
$profile = 'TuVi_TikTok_9x16'
$collection = 'TuVi_Web_Windows'
if (!(Test-Path "$basic\profiles\$profile")) {
    Copy-Item "obs-config\basic\profiles\$profile" "$basic\profiles" -Recurse
}
$file = "$basic\scenes\$collection.json"
if (!(Test-Path $file)) {
    $scene = Get-Content obs-config\basic\scenes\TuVi_TikTok_Live.json -Raw -Encoding UTF8 | ConvertFrom-Json
    $scene.name = $collection
    $item = $scene.sources[0].settings.items[0]
    $item.name = 'Tu Vi Web + TTS'
    $scene.sources[0].settings.items = @($item)
    $scene.sources = @($scene.sources[0], @{
        id='browser_source'; versioned_id='browser_source'; name=$item.name; uuid=$item.source_uuid
        enabled=$true; muted=$false; volume=1.0; monitoring_type=2
        settings=@{url="$url/overlay"; width=1080; height=1920; reroute_audio=$true; shutdown=$false}
    })
    [IO.File]::WriteAllText($file, ($scene | ConvertTo-Json -Depth 20))
}
if (!(Get-Process obs64 -ErrorAction SilentlyContinue)) {
    # Pin the dedicated live profile to VB-CABLE, even if Bluetooth reconnects.
    $cable = Get-PnpDevice -Class AudioEndpoint -PresentOnly -ErrorAction SilentlyContinue |
        Where-Object { $_.Status -eq 'OK' -and $_.FriendlyName -like 'CABLE Input*VB-Audio*' } |
        Select-Object -First 1
    if ($cable -and $cable.InstanceId -match '(\{0\.0\.0\.00000000\}\.\{[a-f0-9-]+\})$') {
        $endpoint = $Matches[1]
        $ini = "$basic\profiles\$profile\basic.ini"
        $config = [IO.File]::ReadAllText($ini)
        $config = $config -replace '(?m)^MonitoringDevice(Id|Name)=[^\r\n]*\r?\n', ''
        $config = $config.Replace('[Audio]', "[Audio]`r`nMonitoringDeviceId=$endpoint`r`nMonitoringDeviceName=$($cable.FriendlyName)")
        [IO.File]::WriteAllText($ini, $config)
    }
    $bin = "$env:ProgramFiles\obs-studio\bin\64bit"
    Start-Process "$bin\obs64.exe" -WorkingDirectory $bin -ArgumentList "--profile $profile --collection $collection --startvirtualcam" -WindowStyle Normal
}
Start-Process $url/dashboard
if (!(Get-Process 'TikTok LIVE Studio' -ErrorAction SilentlyContinue)) {
    Start-Process explorer.exe 'shell:AppsFolder\com.tiktok.livestudio.desktop' -WindowStyle Hidden
}
