import { defineConfig } from 'vitepress'

// DOCS_BASE is set by the GitHub Pages workflow to "/<repository name>/"; locally the site is served from "/".
export default defineConfig({
  title: 'BACnet for Node-RED',
  description: 'Fast, queued BACnet/IP nodes for Node-RED: batched polling, COV, discovery, read and write.',
  base: process.env.DOCS_BASE ?? '/',
  cleanUrls: true,
  lastUpdated: true,
  themeConfig: {
    nav: [
      { text: 'Get started', link: '/getting-started' },
      { text: 'Nodes', link: '/nodes' },
      { text: 'Troubleshooting', link: '/troubleshooting' }
    ],
    sidebar: [
      { text: 'Guide', items: [
        { text: 'Getting started', link: '/getting-started' },
        { text: 'Points', link: '/points' },
        { text: 'Troubleshooting', link: '/troubleshooting' }
      ] },
      { text: 'Reference', items: [
        { text: 'Node reference', link: '/nodes' },
        { text: 'Architecture', link: '/architecture' }
      ] },
      { text: 'Contributing', items: [
        { text: 'Development', link: '/development' }
      ] }
    ],
    search: { provider: 'local' },
    outline: [2, 3],
    footer: { message: 'MIT license. Not affiliated with ASHRAE. BACnet is a registered trademark of ASHRAE.' }
  }
})
