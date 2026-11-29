import { describe, expect, it } from 'vitest'
import { codemodeMcpBridgeHeaders, codemodeMcpBridgeTarget } from './codemode-mcp-bridge'

describe('codemode MCP bridge input', () => {
  it('accepts only plain http on loopback', () => {
    expect(codemodeMcpBridgeTarget('http://127.0.0.1:4100/codemode/mcp')?.href).toBe(
      'http://127.0.0.1:4100/codemode/mcp'
    )
    expect(codemodeMcpBridgeTarget('http://localhost:1/x')).not.toBeNull()
    expect(codemodeMcpBridgeTarget('https://127.0.0.1:4100/x')).toBeNull()
    expect(codemodeMcpBridgeTarget('http://example.com/x')).toBeNull()
    expect(codemodeMcpBridgeTarget('http://127.0.0.1.example.com/x')).toBeNull()
    expect(codemodeMcpBridgeTarget('not a url')).toBeNull()
  })

  it('reads headers as a JSON object of strings', () => {
    expect(codemodeMcpBridgeHeaders(undefined)).toEqual({})
    expect(codemodeMcpBridgeHeaders('{"authorization":"Bearer t"}')).toEqual({
      authorization: 'Bearer t'
    })
    expect(codemodeMcpBridgeHeaders('{"a":1}')).toBeNull()
    expect(codemodeMcpBridgeHeaders('[]')).toBeNull()
    expect(codemodeMcpBridgeHeaders('nope')).toBeNull()
  })
})
