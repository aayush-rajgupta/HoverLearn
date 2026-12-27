# Reporting a vulnerability

For the latest HoverLearn build, use **Security → Report a vulnerability** on the GitHub repository if available. Otherwise contact the maintainer through an existing private channel. Do not post vulnerabilities or keys in public issues.

Include the version, host OS, trust state, provider type, impact and a synthetic reproduction. Omit source files, prompts, actual secrets and private endpoint addresses. For a suspected disclosure, disable automatic hovers, disconnect the provider and revoke the key at the issuer. Review the provider's retention controls. Clearing HoverLearn's local cache cannot recall transmitted requests.

See [privacy and data flow](PRIVACY.md) and [release review](RELEASE-CHECKS.md).
