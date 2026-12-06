$ErrorActionPreference = 'Stop'
$base = 'http://localhost:4000/api'

function Invoke-Api {
  param([string]$Method, [string]$Path, [hashtable]$Body)
  try {
    $params = @{ Method = $Method; Uri = "$base$Path"; UseBasicParsing = $true }
    if ($Body) {
      $params.ContentType = 'application/json'
      $params.Body = ($Body | ConvertTo-Json -Compress)
    }
    if ($env:SMOKE_COOKIE) {
      $params.Headers = @{ Cookie = $env:SMOKE_COOKIE }
    }
    $response = Invoke-WebRequest @params
    Write-Host "$Method $Path -> $([int]$response.StatusCode)"
    return ($response.Content | ConvertFrom-Json)
  } catch {
    $response = $_.Exception.Response
    if ($null -eq $response) {
      Write-Host "$Method $Path -> connection failed: $($_.Exception.Message)"
      return $null
    }
    $code = [int]$response.StatusCode
    $reader = [IO.StreamReader]::new($response.GetResponseStream())
    $text = $reader.ReadToEnd()
    Write-Host "$Method $Path -> $code $text"
    return $null
  }
}

Invoke-Api GET '/health' | Out-Null
$created = Invoke-Api POST '/projects' @{
  code = 'SMOKE-P2'
  name = 'Proyek Uji Phase 2'
  description = 'Dibuat oleh smoke test'
  startDate = '2026-01-01'
  endDate = '2026-12-31'
}
$id = $created.data.id
Write-Host "Created id: $id"

Invoke-Api GET '/projects?search=SMOKE&page=1&limit=10&sortBy=createdAt&sortOrder=desc' | Out-Null
Invoke-Api GET "/projects/$id" | Out-Null
Invoke-Api PUT "/projects/$id" @{ name = 'Proyek Uji Phase 2 (Diubah)'; status = 'COMPLETED' } | Out-Null
Invoke-Api PATCH "/projects/$id/status" @{ status = 'ARCHIVED' } | Out-Null
Invoke-Api POST '/projects' @{ code = 'SMOKE-P2'; name = 'Duplikat' } | Out-Null
Invoke-Api POST '/projects' @{ code = 'X'; name = ''; startDate = '2026-13-99' } | Out-Null
Invoke-Api PATCH "/projects/$id/status" @{ status = 'ACTIVE' } | Out-Null
Invoke-Api DELETE "/projects/$id" | Out-Null
Invoke-Api GET "/projects/$id" | Out-Null
