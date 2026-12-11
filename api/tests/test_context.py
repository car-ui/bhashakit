from bhashakit.context import context_from_key


def test_context_mapping():
    assert context_from_key("cart.checkout_button") == "button"
    assert context_from_key("errors.network") == "error"
    assert context_from_key("home.title") == "title"
    assert context_from_key("signup.emailHint") == "hint"
