# 0050: A browser may keep our files

- **Date:** 2027-01-01
- **Status:** accepted
- **Decided by:** the product owner, with three conditions. How they are met was worked out by the owner of phase 3

## Question

Home Assistant sent our files without a time that a browser may keep them. So a browser guesses, and most of all just after an update it asks again for every file. On the slow line of the speed test a repeat visit to Home then takes 507 ms instead of 105, and 807 instead of 124 with the modules on. May a browser keep the files?

## Result

Yes, for 31 days, as long as Home Assistant lets a browser keep its own files. The conditions of the product owner:

1. Every file is covered by a hash in its address, and a check fails when somebody adds one that is not.
2. After an update the new panel and the new start file are loaded, and after going back the old ones. Tested in a container on both supported versions of Home Assistant.
3. The threat model (T32) and the [contract](../contracts/1.9-pages.md), section 7, say what happens, also on an old tablet that keeps an old panel open.

## How

The option of Home Assistant for this (`cache_headers=True`) does not meet the second condition. Read in the source of Home Assistant 2026.12.3 and aiohttp 3.14.5:

- It reads the files from the disk at every request. Between an update and the restart the address of the old version gives the new panel. A browser would keep that for a month, and get it again after going back.
- A file that is gone can give a 404 with the same 31 days.

So the integration reads its files once, when it starts, and serves them from memory, about 0.7 MB. The address is `/snugboard_static/<hash>/<name>`, with one hash over all files. Anything else is a 404 that is not kept.

## The argument against

- It is code of our own where Home Assistant has a function. It is small: it looks a name up in a list that was made at the start, so no address can lead to another file.
- One changed letter gives every file another address, so after an update a browser fetches all of them again.

## To undo

Register `frontend/` with `async_register_static_paths` and `cache_headers=False` again.
