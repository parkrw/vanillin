fix(site): open tabs survive a deploy

A docs tab opened before a deploy keeps loading pages. The deploy used to delete the previous build's files, so the tab's next click reloaded the page or showed the retry panel; it now keeps the files of builds replaced in the last 7 days.
