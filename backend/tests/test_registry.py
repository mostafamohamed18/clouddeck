from clouddeck.registry import Registry, is_read_op

R = Registry()


def res(svc, rid):
    return next(r for r in R.resources(svc) if r["id"] == rid)


def test_known_resources():
    b = res("s3", "Bucket")
    assert (b["listOp"], b["idField"], b["deleteOp"]) == ("ListBuckets", "Name", "DeleteBucket")
    assert b["fieldMap"]["DeleteBucket"] == {"Bucket": "Name"}
    q = res("sqs", "Queue")
    assert q["itemIsScalar"] and q["fieldMap"]["DeleteQueue"] == {"QueueUrl": "$item"}
    f = res("lambda", "Function")
    assert f["fieldMap"]["ListTags"] == {"Resource": "FunctionArn"}
    assert res("apigateway", "RestApi")["listOp"] == "GetRestApis"


def test_delete_never_without_identifier():
    # Every derived delete/get mapping must identify the item itself, not only its parent.
    for svc in ("ec2", "s3", "iam", "lambda", "dynamodb", "kms", "sqs", "sns", "logs", "ecs", "rds"):
        for r in R.resources(svc):
            for op in (r["deleteOp"], r["getOp"]):
                if op:
                    fm = r["fieldMap"][op]
                    assert any(not v.startswith("$parent.") for v in fm.values()), (svc, r["id"], op, fm)


def test_read_ops():
    assert is_read_op("ListBuckets") and is_read_op("GetCallerIdentity")
    assert not is_read_op("DeleteBucket") and not is_read_op("PutObject")


def test_input_shape_serializes_recursive_shapes():
    s = R.input_shape("dynamodb", "PutItem")
    assert s["root"] in s["shapes"]
    assert "TableName" in s["shapes"][s["root"]]["required"]


def test_identifier_is_first_column():
    for svc, rid in (("ec2", "Vpc"), ("ec2", "Subnet"), ("lambda", "Function"), ("iam", "Role")):
        r = res(svc, rid)
        assert r["columns"][0] == r["idField"], (svc, rid, r["columns"])
