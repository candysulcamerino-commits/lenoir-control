# Servidor local de LENOIR sin instalar nada (usa PowerShell de Windows).
# Uso:  powershell -ExecutionPolicy Bypass -File dev.ps1     y abre http://localhost:5173
$port = 5173
$root = $PSScriptRoot
$tipos = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8';
  '.json'='application/json'; '.webmanifest'='application/manifest+json'; '.png'='image/png'; '.svg'='image/svg+xml'; '.ico'='image/x-icon' }
$http = New-Object System.Net.HttpListener
$http.Prefixes.Add("http://localhost:$port/")
$http.Start()
Write-Host ""
Write-Host "  LENOIR corriendo en  http://localhost:$port" -ForegroundColor Cyan
Write-Host "  (Ctrl + C para detener)"
Write-Host ""
try {
  while ($http.IsListening) {
    $ctx = $http.GetContext()
    $p = [System.Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
    if ($p -eq '/') { $p = '/index.html' }
    $f = [System.IO.Path]::GetFullPath((Join-Path $root ($p.TrimStart('/'))))
    $res = $ctx.Response
    if ($f.StartsWith($root) -and (Test-Path $f -PathType Leaf)) {
      $bytes = [System.IO.File]::ReadAllBytes($f)
      $ext = [System.IO.Path]::GetExtension($f).ToLower()
      $res.ContentType = if ($tipos.ContainsKey($ext)) { $tipos[$ext] } else { 'application/octet-stream' }
      $res.Headers.Add('Cache-Control', 'no-store')
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } else { $res.StatusCode = 404 }
    $res.Close()
  }
} finally { $http.Stop() }
