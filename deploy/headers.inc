# Shared response headers for ip.example.com.
# Kept in a snippet because nginx drops inherited add_header directives in any
# location that declares its own add_header.
add_header Strict-Transport-Security "max-age=31536000" always;
add_header X-Content-Type-Options nosniff always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header X-Frame-Options "DENY" always;
add_header Permissions-Policy "interest-cohort=()" always;
# Deliberately narrow: no default-src / script-src, because Cloudflare injects
# inline scripts (Rocket Loader, challenge platform) that a strict policy would block.
add_header Content-Security-Policy "base-uri 'self'; object-src 'none'; frame-ancestors 'none'" always;
