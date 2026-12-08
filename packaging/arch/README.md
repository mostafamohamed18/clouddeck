The PKGBUILD expects its sibling files next to it. To build locally:

    cp ../config.toml ../clouddeck.env ../systemd/clouddeck.service .
    cp ../../dist/clouddeck-<version>.tar.gz .
    makepkg -si
