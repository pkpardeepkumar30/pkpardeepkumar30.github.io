Welcome to my website!
This is Pardeep Kumar's personal website, sharing my journey, interests, and work in education and entrepreneurship.

## Admin area

The footer has an **Admin login** button that opens `/admin/`. Sign in with username **Admin** and your password
to see your private pages (for example the hiring tracker).

There is no server or outside service. Your private pages are encrypted on your own computer and only the
encrypted file is published; the admin page decrypts it in the browser when the password is right.

To publish or update private pages:

1. Put the pages in the `private/` folder (it is git-ignored, so the originals never reach GitHub).
   A subfolder becomes a section, e.g. `private/hiring/IB_Recruitment_Palwal_Tohana.html` → "Hiring".
2. Run `npm run admin:lock` and choose the Admin password. This writes `public/admin/vault.json` (encrypted).
3. Commit and push `public/admin/vault.json`.

Re-run step 2 whenever a page changes. Forgot the password? Run it again with a new one; there is nothing to reset.

Because the encrypted file is public, the password is what protects it: use at least 12 characters, ideally a
few random words. Old versions of the vault stay in git history, readable with the password they were locked with.
