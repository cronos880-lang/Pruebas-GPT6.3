# Arranca el BAT distribuido, comprueba los ficheros web y detiene solo su proceso.
$ErrorActionPreference = 'Stop'
Expand-Archive -LiteralPath 'entrega/Conversor_GPT_G8_dev.zip' -DestinationPath 'prueba local'
$dir = (Resolve-Path 'prueba local/Conversor_GPT_G8_dev').Path
$server = Start-Process -FilePath 'cmd.exe' -WorkingDirectory $dir -ArgumentList '/c Iniciar_Conversor.bat' -PassThru
try {
    for ($i=0; $i -lt 24; $i++) {
        Start-Sleep -Milliseconds 500
        if ($server.HasExited) { throw 'El iniciador se cerró antes de tiempo.' }
        try {
            $resp = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:8765/' -TimeoutSec 2
            if ($resp.Content -match 'G8[.]1 calidad') { break }
        } catch { continue }
    }
    if ($resp.Content -notmatch 'G8[.]1 calidad') { throw 'No se pudo leer la aplicación local.' }
    $manifest = Get-Content -Raw -LiteralPath (Join-Path $dir 'VERSION.json') | ConvertFrom-Json
    foreach ($prop in $manifest.archivos.PSObject.Properties) {
        $path = $prop.Name.Substring(4)
        Invoke-WebRequest -UseBasicParsing -Uri "http://localhost:8765/$path" -OutFile 'test.bin' -TimeoutSec 30
        if ((Get-FileHash -LiteralPath 'test.bin' -Algorithm SHA256).Hash -ne $prop.Value) { throw "Archivo distinto $path" }
    }
    Write-Output 'Todos los archivos de la aplicación coinciden con el manifiesto.'
} finally {
    if (-not $server.HasExited) { taskkill.exe /PID $server.Id /T /F }
}
