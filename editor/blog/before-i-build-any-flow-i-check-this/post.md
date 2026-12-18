---
title: Klaviyo Flow Live but Not Sending? Check the Trigger
articleTitle: Your Klaviyo Flow Is Live but Not Sending. Here's the One Thing I Check First
excerpt: A flow can be live for months and never send a single email, with nothing on screen looking wrong. The trigger is the first thing to check.
metaDescription: Klaviyo flow live but not sending? Check the trigger metric first. Duplicate metrics and missing onsite tracking can leave a flow waiting for nothing.
keyword: klaviyo flow not sending
cover: text
coverAlt: Title card reading Klaviyo flow live but not sending
---
A Klaviyo flow can be live for months and never send a single email. The status says live, the emails look finished, the filters make sense, and nothing on the screen looks wrong. So it's easy to assume the flow is working and that it just isn't making much money.

That's why, before I build any flow or rewrite a single email in one, I check one thing first: whether the trigger is actually firing.

## What the trigger is

Every flow in Klaviyo starts with a trigger. That's the event that drops someone into the flow, like Viewed Product for a browse abandonment flow, Added to Cart for a cart flow or Started Checkout for a checkout flow.

If that event never arrives, the flow has nothing to start from. It doesn't error, it doesn't warn you, it just sits there waiting. In plain words, it's waiting for a signal that never comes.

## Why a trigger can be dead

And you might be asking, how does a trigger end up dead in the first place? There are a few common ways.

- **Duplicate metrics.** Accounts can end up with two different metrics that have the same name, like two Viewed Product events. If the flow is built on the one that isn't receiving any events, it looks live but never starts.
- **Onsite tracking isn't set up.** Viewed Product needs Klaviyo's onsite tracking on your store. Syncing your product catalogue doesn't fire Viewed Product on its own, so a catalogue that looks fine in Klaviyo doesn't mean browsing is being tracked.
- **The person isn't identified.** Browse events only fire for people Klaviyo can already identify, usually because they've signed up or clicked through from one of your emails. An anonymous visitor browsing your site won't enter a browse flow at all.

None of these show up as a problem on the flow itself, which is why they can go unnoticed for so long. Every email that flow should have sent in that time is a chance you've missed.

## How to check if your trigger is working

The test is simple, and it takes a couple of minutes.

- **Open a real profile.** Use your own, after you've clicked through from one of your emails and browsed a couple of products.
- **Look at the activity feed.** Check that the event the flow uses, like Viewed Product, appears there with the products you looked at.
- **Match the metric.** Open the flow's trigger and make sure it uses that same metric, not a different one with the same name.

If you can't see the event in the profile's activity feed, your flow can't see it either.

## Check every trigger, not just browse

But don't stop at browse. The same check applies to every flow that runs on an event, so cart abandonment, checkout abandonment and post-purchase flows included. A checkout flow built on the wrong Started Checkout metric fails just as quietly as a browse flow.

The worrying part is how long this can go on. A flow with a dead trigger doesn't drop to zero one day and get noticed. It was never sending in the first place, so there's no drop to spot, and it can sit in the account looking finished until someone opens a real profile and checks.

## Why I check the data before the design

I'm a data analyst by background, so I check the data before the design. It's tempting to open a flow that isn't making money and start rewriting subject lines, swapping images or adding discounts. But if the trigger isn't firing, none of those changes will make any difference, because nobody is entering the flow to see them.

So now, when a flow makes nothing, I check the trigger before I touch the copy. Because a flow that never starts can't send anything.

## Want us to check your flows?

This is one of the first things we look at when we take on a new Klaviyo account. If your flows are live but quiet and you'd like a second pair of eyes, you can [book a call](/book-a-call) or read more about [our background in data](/associates/matthew). There's more on judging your emails by what they actually do in [Open rate isn't a result](/blog/open-rate-isnt-a-result).
