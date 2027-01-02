# 0057: What was filled in on the Media page

- **Date:** 2027-01-01
- **Status:** accepted
- **Decided by:** the owner of phase 3, agreed with the product owner. No vote: the form is Wouter's ([0056](0056-home-on-one-screen.md)), and each of these is easy to undo

## Question

Wouter chose the form of the Media page from a sketch. What does it do where the sketch says nothing?

## Result

| What was open | What was built | Why |
|---|---|---|
| What the slider of a group does at 0 and 100 | Who is at an end stays there and the others go on. Somebody who slides back before letting go finds the old differences. Who lets go at 0 has all speakers at 0 | The number beside the slider stays the average. Old volumes that come back later would be a surprise |
| When it sends | At the release, one call for each speaker that changes, and with the keys at most one round every 300 ms | Speakers answer late, and a slider that fights with its own answer jumps |
| A speaker that asks first | The slider of the group and "Pause all" leave it alone, and its name stands there | One yes for several speakers at once is a yes to more than somebody reads |
| What is radio | A person chooses at most 8 sources. Without a choice there is no button | Home Assistant does not say which source is radio, and Snugboard does not guess from a name |
| How to make a group before anything plays | A small card has a button "Speakers" that unfolds the list | In the sketch only a speaker that plays could be joined |
| The cover | A square with the song and the buttons beside it, and not the wide picture of the sketch. Without a cover the square has a sign of music | Real covers are square, and a strip cuts the picture |
| The speaker on Home | It has the slider of its group too, and no list | One group should not have two meanings of one slider |

Wouter saw the page built in the demo on 2027-01-02, with the square cover, and approved it. With that the form of Media is final. That demo house has no TV and no radio, so he has not seen the row with those buttons, nor the choice of the radio. To undo it: take `radio` out of `modules.media`, and the button goes.

## Not verified

Nobody tried this with real speakers. How long Snugboard waits for an answer (5 seconds) and how much a speaker may round (3 percent) are guesses, in `TRIAL` in `frontend/src/modules/group-volume.ts`.

## The argument against

- A slider that sends nothing before the release gives no sound to judge by while sliding.
- Who never opens Extras will not know that there can be a button Radio.
