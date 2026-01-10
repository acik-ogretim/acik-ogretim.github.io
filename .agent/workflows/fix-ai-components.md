---
description: Fix TypeScript errors and finalize AI component integration in acik-ogretim-portal
---

# Implementation Plan - Fix AI Components & TypeScript Errors

Integrating AI components from `agent-starter` has introduced several TypeScript errors and layout issues in `MessageParts.tsx`. This plan outlines the steps to resolve these errors and ensure complete feature parity.

## 1. Fix TypeScript Scope and Type Definitions
- Move `Part`, `ReasoningPart`, `ToolPart`, and `FilePart` type definitions to the top level of `MessageParts.tsx`.
- Ensure `ExtendedUIMessage` is imported correctly as a type.
- Resolve duplicate `FilePart` identifier by consolidating definitions.

## 2. Resolve Property Access Errors
- Use explicit type casting `(p as Extract<Part, { type: 'text' }>)` when mapping over parts filtered by type.
- Fix `ReasoningPart` access in `ChainOfThought` rendering logic.
- Ensure `text` property is accessed safely in all `useMemo` hooks.

## 3. Fix Logic and Narrowing Issues
- Investigate why `message` is inferred as `never` at line 533 and fix the narrowing logic.
- Verify `hasTimestamp` and `hasModel` type guards are working as expected.

## 4. Finalize Component Porting
- Review `shimmer.tsx` to ensure `motion` components are handled safely for the environment.
- Verify `ModelSelector`, `Suggestion`, and `WebPreview` components are fully functional and correctly translated.

## 5. Verification
- Run `npx tsc --noEmit` on the affected files.
- Manual verification of the Chatbot UI to ensure no regressions in rendering.
