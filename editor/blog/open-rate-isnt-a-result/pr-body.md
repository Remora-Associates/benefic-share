Draft blog posts from Benefic. **Merging this PR publishes them** (Lovable syncs `main`).

- **Your Email Open Rate Isn't a Result. Here's What to Judge Your Emails On Instead** (`/blog/open-rate-isnt-a-result`): script `take-open-rate`, reel job `take-open-rate`; 947 words; target search "email open rate" (no search data yet: OpenSEO not connected)
- **The Customer Testimonial Email: Why Five-Star Reviews Fail, and How to Pick the Ones That Sell** (`/blog/the-customer-testimonial-email`): script `customer-testimonial`, reel job `customer-testimonial`; 860 words; target search "customer testimonial email" (no search data yet: OpenSEO not connected)

Site checks on this branch: vitest pass · build pass.

Before merging:
- [ ] Read each post in the Lovable preview at phone and desktop width
- [ ] Every number has its source
- [ ] The cards look right on /blog
- [ ] Byline and bio are right (taken from the site's own team bio)

Site changes carried by the first blog PR: an optional `label` on `BlogPost` (own posts say "Article", the guest post keeps "Guest post"), and the posts test now checks slugs are unique instead of expecting exactly one post. Pictures are plain files in `public/images/blog/<slug>/` (Lovable `*.asset.json` files can only be made inside Lovable).

🤖 Generated with [Claude Code](https://claude.com/claude-code)