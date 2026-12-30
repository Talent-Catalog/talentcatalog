---
permalink: v280/opc_infrastructure.html
title: A New Home on OPC Infrastructure
description: Talent Catalog now runs entirely on Open Pathway Collective infrastructure
sass:
  style: compressed
---

# A New Home on OPC Infrastructure

<div class="card-image-container">
    <img class="card-image"
         src="../release-notes/v2.8.0/images/OpcInfrastructure.png"
         alt="Illustrative graphic (not a screenshot): the Talent Catalog logo settling into a
              new home labelled Open Pathway Collective, with the tctalent.org address unchanged
              above it"
    >
</div>

Talent Catalog was created by Talent Beyond Boundaries (TBB) and is now maintained by Open Pathway
Collective (OPC). Over the last few releases we've been moving it, piece by piece, onto OPC's own
infrastructure. With this release, that move is complete.

## 🏠 A New Home

Talent Catalog now runs entirely on OPC infrastructure. Its services and its database have moved
to OPC's own cloud account, joining the infrastructure we consolidated there in
[v2.7.0](../v270/platform_and_security).

Having everything in one place, under the organisation that maintains it, makes Talent Catalog
simpler to run, easier to secure and easier to account for.

## ✅ No Downtime, Nothing to Do

The move happened without any downtime. The address is still **tctalent.org**, and users,
partners and candidates don't need to change anything: bookmarks, links and sign-ins all work
exactly as before.

## 📦 What Moved

<div class="card-image-container">
    <img class="card-image"
         src="../release-notes/v2.8.0/images/OpcMigrationOverview.png"
         alt="Illustrative diagram (not a screenshot): three boxes labelled Talent Catalog
              application and database, API, and Skills extraction service, each moving from a
              TBB cloud account on the left to an OPC cloud account on the right, with their web
              addresses tctalent.org, api.tctalent.org and skills.tctalent.org travelling with
              them"
    >
</div>

- **The Talent Catalog application and its database**, holding candidate and user records.
- **The Talent Catalog API**, used by partner services to work with Talent Catalog data.
- **The skills extraction service**, which powers skill-aware AI matching.
- **Their web addresses**, so tctalent.org and its related addresses now point to the new home.

## 🔐 Secrets Kept Safer

Every application needs a few secrets to run, such as passwords for its database and keys for
the services it talks to. These are now held in secure parameter storage and read by the
application only when it starts, rather than being copied into its configuration. Sensitive
values are never written out in plain text, and the process for adding a new one is documented
for the team.

## 🚀 What's Next

The services that used to run in TBB's cloud accounts have all moved. Next, we'll complete the
retirement of those legacy TBB accounts, once the last of the data that still lives there has
been migrated.
