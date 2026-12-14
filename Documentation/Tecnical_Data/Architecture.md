# Arquitecture For the Proyect 
- Layered architecture (MVC).
- Web application.
- REST controllers: /api/...
- Services: SalesManagement, AppointmentManagement, InventoryManagement.
- Services also hold the SQL queries (database access through a mysql2 pool); there is no separate repository layer.
- PDF contract and receipt generation (used exclusively within the Java application).
