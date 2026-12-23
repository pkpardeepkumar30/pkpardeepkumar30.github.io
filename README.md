Welcome to my website!
This is Pardeep Kumar's personal website, sharing my journey, interests, and work in education and entrepreneurship.

## Admin area

The footer has an **Admin login** button that opens `/admin/`. Sign in with username **Admin** and your password
to see your private pages (for example the hiring tracker).

There is no server or outside service. Your private pages are encrypted on your own computer and only the
encrypted file is published; the admin page decrypts it in the browser when the password is right.

Where the tracker lives: `private/hiring/IB_Recruitment_Palwal_Tohana.html`. Keep this one copy and save every
new version over it, with the same name. The `private/` folder is git-ignored, so the original never reaches GitHub.
A subfolder becomes a section on the admin page (`private/hiring/` → "Hiring").

After updating it, run:

    npm run admin:publish

It asks for the Admin password, encrypts the pages into `public/admin/vault.json`, commits only that file, and
pushes. The site updates a minute or two later. If nothing changed, it does nothing. It stops with a message if you
are not on `main`, or if a newer copy of the tracker was saved in the main website folder by mistake.

To change the password: run `npm run admin:lock` with the new password, then `npm run admin:publish`.
Forgot the password? Do the same; there is nothing to reset.

Because the encrypted file is public, the password is what protects it: use at least 12 characters, ideally a
few random words. Old versions of the vault stay in git history, readable with the password they were locked  with.
