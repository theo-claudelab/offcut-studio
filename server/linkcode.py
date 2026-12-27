"""Prints a new link code. Letters and digits that look alike are left out."""
import secrets


def new_code() -> str:
    c = "".join(secrets.choice("23456789ABCDEFGHJKMNPQRSTUVWXYZ") for _ in range(8))
    return f"{c[:4]}-{c[4:]}"


if __name__ == "__main__":
    print(new_code())
