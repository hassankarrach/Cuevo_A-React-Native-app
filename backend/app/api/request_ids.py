from uuid import UUID, uuid4


def request_id_from_header(value: str) -> str:
    try:
        parsed_request_id = UUID(value)
        if str(parsed_request_id) == value.lower():
            return str(parsed_request_id)
    except (ValueError, AttributeError):
        pass
    return str(uuid4())
