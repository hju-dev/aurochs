// Which IP addresses Recon may connect to (S5). The blocks are IANA's special-purpose registries plus multicast
// (docs/SOURCES.md, "Crawling and network safety"). Every listed block is refused, including the few IANA marks as
// globally reachable: they are shared services, never a business's website.
import { BlockList, isIP } from 'node:net'

const IPV4_BLOCKS = [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24',
  '192.31.196.0/24', '192.52.193.0/24', '192.88.99.0/24', '192.168.0.0/16', '192.175.48.0/24', '198.18.0.0/15',
  '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4',
]
// Special blocks inside 2000::/3, the only range IANA assigns to ordinary public addresses. Everything outside it is
// refused first: loopback, link-local, unique-local, multicast, and the ranges that can hide an IPv4 address.
const IPV6_BLOCKS = ['2001::/23', '2001:db8::/32', '2002::/16', '2620:4f:8000::/48', '3fff::/20']

function blockList(blocks: string[], family: 'ipv4' | 'ipv6') {
  const list = new BlockList()
  for (const block of blocks) {
    const [network, prefix] = block.split('/')
    list.addSubnet(network!, Number(prefix), family)
  }
  return list
}
const special4 = blockList(IPV4_BLOCKS, 'ipv4')
const special6 = blockList(IPV6_BLOCKS, 'ipv6')
const globalUnicast6 = blockList(['2000::/3'], 'ipv6')

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip)
  if (family === 4) return !special4.check(ip, 'ipv4')
  if (family === 6) return globalUnicast6.check(ip, 'ipv6') && !special6.check(ip, 'ipv6')
  return false
}
