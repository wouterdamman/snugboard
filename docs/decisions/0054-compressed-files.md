# 0054: The files of the panel travel compressed

- **Date:** 2027-01-01
- **Status:** accepted
- **Decided by:** a vote of three, 3-0, after the product owner agreed to look for speed here
- **Belongs to:** [0050](0050-a-browser-may-keep-our-files.md), [contract 1.9](../contracts/1.9-pages.md), section 7

## Question

The room with ten controls was over its speed limit, and nearly all of the time is the slow line. Our files travel as plain text. Do we send them compressed, and where is that made?

## Options

Measured on one laptop, with the slow line and the slow processor of the speed test, in the middle of five loads. All code is 581 kB, and 222 kB with gzip.

| Page | Plain | gzip |
|---|---|---|
| Room with ten controls | 2,070 ms | 1,266 ms |
| Room | 1,809 ms | 1,057 ms |
| Home | 1,162 ms | 690 ms |

1. **A, gzip at the start:** the integration makes a compressed copy of each text file once, when it reads them, and sends it to a browser that accepts it.
2. **B, at build time:** the package carries the compressed files next to the plain ones.
3. **C, no compression:** take 6 to 9 kB out of the signs and styles. That gives 30 to 45 ms.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Simplicity and upkeep | A | The copy is made from the very bytes that the address is made of, so nothing has to prove that two files match. B touches the build, the package, its checks and the install script | Every home repeats at each start what the build could do once, and keeps both copies in memory |
| 2 | Security and failure | A | The two versions cannot disagree. With B, a damaged compressed file next to a good plain one could stay in browsers for a month, and our checks do not look inside it | It adds choosing between two answers to a page without a login, where a mistake gives an empty panel |
| 3 | The user, and what is usual | A | People get the whole gain, and nothing new can break an installation | B is how Home Assistant does it with its own files |

## Result

A, 3-0.

## How

- The address stays a hash of the plain files, because gzip can give other bytes on another computer.
- Only a text file that gets smaller has a compressed copy. Fonts are compressed already.
- The compressed copy goes only to a browser that says it accepts gzip, read by the rules (`gzip;q=0` and `*;q=0` say no). Anything we do not understand gets the plain file. Both answers have `Vary: Accept-Encoding`.
- We do not use the compression of aiohttp itself: it does the work at every request, and reads `gzip;q=0` as yes.
- There is no ETag, as before: the address is the version. HEAD, which had no answer until now, gets the same headers as GET.
- Brotli would save 11 % more, but browsers ask for it only over https, and many homes use http.
- The size limits keep counting plain bytes: a slow tablet still has to read them all.

## To undo

`find` in `panel_files.py` stops choosing the compressed copy.
