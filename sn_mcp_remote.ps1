# stdio bridge for Claude Desktop: fetches a fresh OAuth token, then runs mcp-remote against the SPM MCP endpoint.
# Keep stdout clean (it carries MCP protocol traffic).
. (Join-Path $PSScriptRoot 'sn_oauth.ps1')
$e = Get-SnEnv
$env:AUTH_HEADER = "Bearer $(Get-SnToken)"
& npx.cmd -y mcp-remote "$($e.SN_BASE_URL)/sncapps/mcp-server/mcp/sn_spm_mcp_spm_mcp_server" --header 'Authorization:${AUTH_HEADER}'
