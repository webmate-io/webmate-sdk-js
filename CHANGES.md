# Changelog

All notable changes to the webmate JavaScript SDK will be documented in this file.

## [Unreleased]
### Bug Fixes
- Export `FactRequest` and `FactType` from the package and serialize `requestedFacts` parameters as `params.value` when creating a browser session state.

## [0.35.0] - 2026-12-07
### New Features
- New method `packages.deletePackage` that deletes a package
### Bug Fixes
- `DeviceClient.resetDevice` now resets the device; it used to release it instead
- `DeviceClient.installAppOnDevice` now installs the package's `origPackageId` instead of the package document id when `instrumented` is false, so the installation succeeds and the wait for it completes.
- `DeviceClient.installAppOnDevice` now waits for the installation it requested (matched by installation id) instead of returning as soon as the device reports any finished installation of the same package. It fails immediately if the device reports the installation as failed, and with a descriptive error on timeout.
- Support platform strings without an OS version, such as `LINUX`. `Platform.platformVersion` is now optional.
### Dependency Updates
- Update runtime dependencies, including Axios 1.20.0, Immutable.js 3.8.4, and UUID 11.1.1. Preserve CommonJS and TypeScript 4.2 build compatibility.

## [0.34.0] - 2026-9-9
### New Features
- `DeviceClient.requestDeviceByRequirements` accepts an optional `useDeployed` flag, passed through to the API as a query parameter

## [0.33.3] - 2026-08-11
### New Features
- New method `packages.getPackagesForProject` that allows to query complete info for all packages of a given Project

## [0.33.2] - 2025-10-06
### New Features
- `BrowserSessionStateExtractionConfig` does now accept an optional array of `requestedFacts` that can be used to trigger analysis plugins ("fact agents)".

## [0.33.1] - 2025-09-17
### Updates
- Update dependencies with critical vulnerabilities
- Pin dependency version as a preventive measure for Shai-Hulud

## [0.33.0] - 2025-07-10
### Fixes
- Make email address optional in WebmateAuthInfo

## [0.32.0] - 2025-05-20
### Updates
- Update dependencies with critical vulnerabilities

## [0.31.0] - 2025-04-24
### Updates
- Updated route to query artifacts to use a non-deprecated api route

## [0.30.1] - 2025-03-05
### Fixes
- Fix error when uploading large packages to webmate

## [0.30.0] - 2024-02-05
### New
- A function in the device client to configure the simulation of biometric authentication
- Functions to retrieve the browser session info (including the device id) for a running Selenium test

## [0.29.10] - 2024-01-16
### Fixes
- Wait for test run creation/completion to finish
  - Functions to create or finish a test run are now blocking
  - Selenium actions will no longer go missing

## [0.29.9] - 2023-09-26
### Fixes
- Compatibility change for webmate release 2023.4.0

## [0.29.8] - 2023-07-11
- Fix problem where testmails could not be created

## [0.29.3] - 2021-04-09
- Fixed structure of test run device info.

## [0.29.0] - 2021-02-22

###New
- Major overhaul of SDK

## [0.28.0] - 2020-02-11

###New
- Synchronized versioning with webmate Java SDK
- Added artifact functionality
    -  Users can query and retrieve artifacts
- Added functionality to terminate a BrowserSession
- Added device functionality
    - Users can query existing devices for a project
    - Users can query available templates for a project
    - Users can create, delete, redeploy and synchronize a device
- Added functionality to query existing jobs for a project
- Added Mailtest functionality
    - Users can request a mail address that they can use during a test
    - Users can also retrieve Mails that are sent to this address to execute additional tests on the mail

