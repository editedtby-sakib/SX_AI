"""HTTPS for the phone, so the iPhone allows its microphone (browsers only allow it on secure pages).

SX AI makes its own small certificate authority ("SX AI Home CA") the first time phone access is used:
- Its private key never leaves this PC (data/tls/, not in git). Nothing is downloaded or uploaded.
- The CA is *name-constrained* to private home-network addresses (192.168.x.x, 10.x.x.x, 172.16-31.x.x),
  (plus this PC's own 127.x), so even if someone copied it, it could not vouch for any real website.
- The server certificate lists this PC's current home-network address and is renewed when it changes.
The user installs the CA on the iPhone once (Settings → Profile Downloaded → Install, then
Settings → General → About → Certificate Trust Settings → turn on "SX AI Home CA").
"""

import datetime as dt
import ipaddress
import logging
from pathlib import Path

log = logging.getLogger("sxai.tls")

PRIVATE_NETS = [ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8")]
CA_NAME = "SX AI Home CA"


def tls_dir(data_dir: Path) -> Path:
    return data_dir / "tls"


def ca_cert_path(data_dir: Path) -> Path:
    return tls_dir(data_dir) / "ca.crt"


def _write_private(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def ensure_certs(data_dir: Path, ips: list[str]) -> tuple[Path, Path] | None:
    """Creates (once) the CA and (when the addresses change) the server certificate.
    Returns (cert_file, key_file) for the HTTPS server, or None if the crypto library is missing."""
    try:
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import ec
        from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID
    except ImportError:
        log.warning("HTTPS for the phone is off: the 'cryptography' package is not installed")
        return None

    d = tls_dir(data_dir)
    ca_key_f, ca_crt_f = d / "ca.key", d / "ca.crt"
    key_f, crt_f, ips_f = d / "server.key", d / "server.crt", d / "server.ips"
    now = dt.datetime.now(dt.timezone.utc)
    nopw = serialization.NoEncryption()

    if not (ca_key_f.exists() and ca_crt_f.exists()):
        ca_key = ec.generate_private_key(ec.SECP256R1())
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, CA_NAME),
                          x509.NameAttribute(NameOID.ORGANIZATION_NAME, "SX AI (this PC only)")])
        ca = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
              .public_key(ca_key.public_key()).serial_number(x509.random_serial_number())
              .not_valid_before(now - dt.timedelta(days=1)).not_valid_after(now + dt.timedelta(days=3650))
              .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
              .add_extension(x509.KeyUsage(digital_signature=True, key_cert_sign=True, crl_sign=True,
                                           content_commitment=False, key_encipherment=False,
                                           data_encipherment=False, key_agreement=False,
                                           encipher_only=False, decipher_only=False), critical=True)
              .add_extension(x509.NameConstraints(
                  permitted_subtrees=[x509.IPAddress(n) for n in PRIVATE_NETS], excluded_subtrees=None),
                  critical=True)
              .add_extension(x509.SubjectKeyIdentifier.from_public_key(ca_key.public_key()), critical=False)
              .sign(ca_key, hashes.SHA256()))
        _write_private(ca_key_f, ca_key.private_bytes(serialization.Encoding.PEM,
                                                      serialization.PrivateFormat.PKCS8, nopw))
        ca_crt_f.write_bytes(ca.public_bytes(serialization.Encoding.PEM))
        for f in (key_f, crt_f, ips_f):
            f.unlink(missing_ok=True)
        log.info("Created the SX AI Home CA (private to this PC)")

    wanted = sorted({ip for ip in ips if ip} | {"127.0.0.1"})
    if crt_f.exists() and key_f.exists() and ips_f.exists() and ips_f.read_text().split() == wanted:
        cert = x509.load_pem_x509_certificate(crt_f.read_bytes())
        if cert.not_valid_after_utc - now > dt.timedelta(days=30):
            return crt_f, key_f

    ca_key = serialization.load_pem_private_key(ca_key_f.read_bytes(), password=None)
    ca = x509.load_pem_x509_certificate(ca_crt_f.read_bytes())
    key = ec.generate_private_key(ec.SECP256R1())
    cert = (x509.CertificateBuilder()
            .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "SX AI")]))
            .issuer_name(ca.subject).public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - dt.timedelta(days=1)).not_valid_after(now + dt.timedelta(days=397))
            .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address(i)) for i in wanted]),
                           critical=False)
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), critical=False)
            .sign(ca_key, hashes.SHA256()))
    _write_private(key_f, key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, nopw))
    crt_f.write_bytes(cert.public_bytes(serialization.Encoding.PEM) + ca.public_bytes(serialization.Encoding.PEM))
    ips_f.write_text(" ".join(wanted))
    log.info("HTTPS certificate made for %s", ", ".join(wanted))
    return crt_f, key_f


def ca_der(data_dir: Path) -> bytes | None:
    """The CA certificate (public part only) in the format iPhones install."""
    f = ca_cert_path(data_dir)
    if not f.exists():
        return None
    from cryptography import x509
    from cryptography.hazmat.primitives import serialization
    return x509.load_pem_x509_certificate(f.read_bytes()).public_bytes(serialization.Encoding.DER)


def ca_fingerprint(data_dir: Path) -> str | None:
    """SHA-256 of the CA, shown on the PC so it can be compared with the one on the phone."""
    der = ca_der(data_dir)
    if der is None:
        return None
    import hashlib
    h = hashlib.sha256(der).hexdigest().upper()
    return " ".join(h[i:i + 4] for i in range(0, 16, 4))
