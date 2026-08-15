# iOS Performance And Web Parity Audit

Date: 2026-07-01

## Summary

The iOS app remains the richer product surface. The web app now has desktop equivalents for the primary non-native flows: Brain, Vault, Memories, Today, Tasks, Insights, Skills, Health, Achievements, Import, Soul/personality, Data Access, Notifications, and Plugins. These pages consume existing LuminaVaultServer `/v1/*` endpoints and do not require OpenAPI or server changes.

The iOS performance assessment is code-backed, not Instruments-backed. The current cross-surface work already addressed several high-impact chat and graph issues, but runtime traces are still required before claiming measured performance gains.

## iOS Performance Findings

1. Brain graph is the highest-risk render surface.
   Evidence: `BrainGraphCanvas` drives a `Canvas` from `TimelineView`, draws blurred edge/node glow layers, and responds to gestures. Current gates cap to 60 fps, pause offscreen, and pause at rest. Next validation should capture Brain pan/zoom and idle with SwiftUI timeline and Time Profiler.

2. Home is broad and visually expensive.
   Evidence: `HomeView` combines a mascot hero, particle background, shadow-heavy cards, multiple lazy destinations, and seven parallel data requests. Keep destination construction lazy and validate card redraw scope during dashboard refresh.

3. Chat streaming is improved but needs long-stream traces.
   Evidence: current chat code renders pending assistant output in a leaf row and scrolls via a throttled revision rather than every token. Validate MarkdownUI finalization, image previews, and scroll animation under long responses.

4. Vault/markdown views should keep derived work out of body.
   Evidence: iOS already caches finalized assistant markdown and image URLs. Keep that pattern for vault markdown/wikilinks and move filtering/sorting into view models when lists grow.

5. Decorative animation layers need a Reduce Motion/Low Power audit.
   Evidence: app-wide Rive, `TimelineView`, `Canvas`, blur, and glow components appear across home, empty states, logos, graph, and chat.

## Web Parity Matrix

| iOS surface              | Web status                     | Endpoints                                                                                                              |
| ------------------------ | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Home                     | Existing                       | `/v1/dashboard/*`, `/v1/tasks`, `/v1/insights`, `/v1/analytics/usage-summary`                                          |
| Think/chat               | Existing                       | `/v1/conversations`, `/v1/conversations/{id}/messages/stream`                                                          |
| Spaces                   | Existing metadata view         | `/v1/spaces`                                                                                                           |
| Brain                    | Added                          | `/v1/memory/graph`                                                                                                     |
| Vault files              | Added                          | `/v1/vault/files`, `/v1/vault/files/{path}`                                                                            |
| Memories                 | Added                          | `/v1/memory`, `/v1/memory/search`, `/v1/memory/{id}/lineage`                                                           |
| Today                    | Added                          | `/v1/me/today`, `/v1/skills/outputs`                                                                                   |
| Tasks/work               | Added                          | `/v1/tasks`, `/v1/todos`, `/v1/projects`, `/v1/reminders`, `/v1/sessions`                                              |
| Insights                 | Added                          | `/v1/insights`, `/v1/insights/synthesis/latest`, `/v1/insights/{id}/dismiss`                                           |
| Skills                   | Added                          | `/v1/skills`                                                                                                           |
| Health                   | Added                          | `/v1/health`, `/v1/health/daily`                                                                                       |
| Achievements             | Added                          | `/v1/achievements`, `/v1/achievements/recent`                                                                          |
| Import                   | Added                          | `/v1/import`, `/v1/import/{id}`, `/v1/import/{id}/categorize`, `/v1/import/{id}/approve`                               |
| Soul/personality         | Added                          | `/v1/soul`                                                                                                             |
| Data access              | Added                          | `/v1/apple/consent`                                                                                                    |
| Notifications            | Added                          | `/v1/me/apns-categories`                                                                                               |
| Plugins                  | Added                          | `/v1/plugins/catalog`, `/v1/plugins/installs`                                                                          |
| Native-only device flows | Managed as desktop equivalents | APNS/device registration, HealthKit ingest, Photos ingest, biometric unlock, and camera/QR scanning remain iOS-native. |

## Follow-up Validation

- Run iOS Instruments captures for Brain pan/zoom, Home refresh, long chat stream, Vault markdown reader, and Settings scroll.
- Run browser performance captures for Brain graph, Vault large list, long chat, and Home refresh.
- Add binary authenticated download/upload helpers before exposing full Vault export/upload as polished desktop workflows.
- Add mutation forms for Projects, Todos, Reminders, Skills, Plugins, and Memories after the read parity routes are stable.
