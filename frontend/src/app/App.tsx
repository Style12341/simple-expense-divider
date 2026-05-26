import { BrowserRouter, Routes, Route } from "react-router-dom";
import Layout from "./Layout";
import Home from "../pages/Home";
import GroupDashboard from "../pages/GroupDashboard";
import AddExpense from "../pages/AddExpense";
import EditExpense from "../pages/EditExpense";
import People from "../pages/People";
import Export from "../pages/Export";
import Join from "../pages/Join";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="groups/:groupId" element={<GroupDashboard />} />
          <Route path="groups/:groupId/expenses/new" element={<AddExpense />} />
          <Route path="groups/:groupId/expenses/:expenseId/edit" element={<EditExpense />} />
          <Route path="groups/:groupId/people" element={<People />} />
          <Route path="groups/:groupId/export" element={<Export />} />
          <Route path="join/:token" element={<Join />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
