# Source for the blog post "before-i-build-any-flow-i-check-this"

Script: rt-dead-trigger (RUBRIC, version A, stage torecord)
Title: Before I build any flow, I check this first
Job: none (not recorded yet)

## Chosen hook
A flow can be live for months and never send a single email. But nothing on the screen looks wrong. So before I build any flow, I check one thing first.

## Other hooks
- There's a reason a live abandonment flow can sit there sending nothing, and it has nothing to do with the emails.
- If your browse flow makes no money, check what starts it before you touch the copy.

## Script body (cues kept: [SHOW] = what was on screen, [FOOTNOTE] = a source)
[SHOW: the Klaviyo flow trigger box reading Viewed Product] So the thing I check is the trigger. That's the event that starts the flow.

So why would a trigger be dead?

[SHOW: a metrics list with two Viewed Product metrics] Because accounts can end up with duplicate metrics, like two different Viewed Product events. Build on the dead one, and the flow looks live, but it just sits there. In plain words, it's waiting for a signal that never comes.

And that's a chance you miss with every email it should have sent.

I'm a data analyst by background, so I check the data before the design.

[PROOF: Matthew to add a real account where a flow had a dead trigger, no client named, or cut this line]

But a duplicate isn't the only way it breaks. Syncing your product catalogue doesn't fire Viewed Product on its own.

And browse only fires for people Klaviyo can already identify.

So how do you know if yours is dead?

[SHOW: one real profile's activity feed with Viewed Product events scrolling past] The test is simple. Open one real profile and look at its activity feed. If you can't see the event there, your flow can't either.

But don't stop at browse. Check every trigger, cart and checkout included.

So now, when a flow makes nothing, I check the trigger before I touch the copy.

Because a flow that never starts can't send anything.

Comment TRIGGER and I'll send you [fill in: what TRIGGER sends].

## Caption
A flow can be live for months and never send a single email.

Why is my Klaviyo flow live but not sending? Check the trigger metric first: duplicate metrics (like two Viewed Product events) and missing onsite tracking can leave a flow waiting for an event that never arrives.

Open one real profile's activity feed. If the event isn't there, the flow can't see it either.
Browse flows only fire for people Klaviyo can already identify.

#klaviyo #emailmarketing #emailflows #ecommerce #dtc #browseabandonment #retention #shopify

## References (the only sources numbers may come from, plus public sources you link in the post)
- §1: Viewed Product needs onsite tracking and fires only for identified people; a catalogue sync alone does not fire it, check Viewed Product appears in a real profile's activity feed. §3 HOUSE RULE: check the trigger metric has events before building; duplicate Viewed Product metrics exist and a dead trigger means a silent flow (Z:\Remora Associates\CLAUDE CODE\EMAIL SYSTEMS\knowledge\email-playbook\browse-abandonment.md)
- about-me.md §1 and §8
- Structure: Personal Learning/Epiphany. Format: Personal Learning. Hook archetype: Investigator (Authority story brick). Visual hook: Setting Down Phone (brain hooks.md §6). Retention levers: Raw Intrigue + Perceived Deep Value (formats-ideas.md §4). Shock score: 92/100 (writer's estimate, not tested). Comment-bait words: data analyst, Viewed Product, duplicate, months. Trust beat between 10 and 30 s (scripts.md §6). Anticipation tease inside the hook. Re-hooks on "But". Last line before the CTA loops to hook line 1. [PROOF] needed: yes. Written 2026-12-13 for retention (Matthew's ask), humanizer pass done (script mode, minimum edits).

## Pictures you can use in post.md as image:<name>
- none: the post will get a branded text card only
