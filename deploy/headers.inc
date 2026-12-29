# Shared response headers for the IP query page.
# Kept in a snippet because nginx drops inherited add_header directives in any
# location that declares its own add_header.
add_header Strict-Transport-Security "max-age=31536000" always;
add_header X-Content-Type-Options nosniff always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header X-Frame-Options "DENY" always;
add_header Permissions-Policy "interest-cohort=()" always;
# Deliberately narrow: no default-src / script-src, in case an optional edge
# proxy injects inline scripts that a strict policy would block.
add_header Content-Security-Policy "base-uri 'self'; object-src 'none'; frame-ancestors 'none'" always;
