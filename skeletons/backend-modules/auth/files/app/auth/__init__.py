"""Authentication package for {{project_name}}.

Exposes a demo-grade login route + persona registry. Mount the router from the
agent fill-slot (app/agent.py):

    from app.auth.routes import router as auth_router
    app.include_router(auth_router)

or::

    from app.auth.routes import register_auth
    register_auth(app)
"""
