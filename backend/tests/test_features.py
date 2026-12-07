import botocore.session

from clouddeck.features import map_feature, parse_feature_501, tokens

S = botocore.session.get_session()


def op(svc, name):
    return S.get_service_model(svc).operation_model(name)


def test_tokens_handle_acronyms():
    assert tokens("IPv6CidrBlock") == ["ipv6", "cidr", "block"]
    assert tokens("Ipv4IpamPoolId") == ["ipv4", "ipam", "pool", "id"]


def test_parse_feature_501():
    msg = "operation CreateVpc with a VPC encryption control configuration is scaffolded but not implemented"
    assert parse_feature_501("CreateVpc", msg) == "with a VPC encryption control configuration"
    assert parse_feature_501("CreateVpc", "operation CreateVpc is scaffolded but not implemented") is None


def test_mapping_is_strict():
    assert map_feature(op("ec2", "CreateVpc"), "with a VPC encryption control configuration") == [
        "VpcEncryptionControl"
    ]
    assert map_feature(op("ec2", "RunInstances"), "with IPv6 addresses") == ["Ipv6Addresses"]
    # never map onto a field that merely shares one word
    assert map_feature(op("lambda", "Invoke"), "for a larger payload") == []
    assert "CidrBlock" not in map_feature(op("ec2", "CreateVpc"), "with an IPv6 CIDR block chosen from an address pool")
