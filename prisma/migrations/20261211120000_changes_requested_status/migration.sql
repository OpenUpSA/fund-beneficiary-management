-- "Changes requested": a submitted form sent back to the LDA to fix and submit again
INSERT INTO "FormStatus" ("label", "icon", "createdAt", "updatedAt")
SELECT 'ChangesRequested', 'MessageSquareWarning', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "FormStatus" WHERE "label" = 'ChangesRequested');
