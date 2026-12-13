/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.report.pdf;

import commonTasks.dto.MvtArticleParams;
import commonTasks.dto.SalesStatsParams;
import dal.TUser;
import java.io.IOException;
import java.time.LocalDate;
import java.time.LocalTime;
import javax.ejb.EJB;
import javax.servlet.ServletException;
import javax.servlet.http.HttpServlet;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import javax.servlet.http.HttpSession;
import org.apache.commons.lang3.StringUtils;
import util.Constant;

/**
 *
 * @author DICI
 */
public class SockServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    @EJB
    Stock stockService;

    private enum Action {
        VALORISATION, VALORISATION_EXCEL, RUPTURE_PHARMAML, UG, VENTE_TIERS_PAYANT_GROUP, VENTE_TIERS_PAYANT,
        ARTICLE_VENDUS_DETAIL, ARTICLE_VENDUS_RECAP, SUIVI_MVT_PRODUIT
    }

    protected void processRequest(HttpServletRequest request, HttpServletResponse response)
            throws ServletException, IOException {
        response.setContentType("application/pdf");
        HttpSession session = request.getSession();
        TUser tUser = (TUser) session.getAttribute(Constant.AIRTIME_USER);
        String action = request.getParameter("mode");
        String dtStart = request.getParameter("dtStart");
        String dtEnd = request.getParameter("dtEnd");
        String groupeId = request.getParameter("groupeId");
        String tiersPayantId = request.getParameter("tiersPayantId");
        String query = request.getParameter("query");
        String typeTp = request.getParameter("typeTp");
        String end = request.getParameter("END");
        String begin = request.getParameter("BEGIN");
        String rayonId = request.getParameter("rayonId");
        String search = request.getParameter("search");
        String grossisteId = request.getParameter("grossisteId");
        try {
            traiter(request, response, tUser, action, dtStart, dtEnd, groupeId, tiersPayantId, query, typeTp, end,
                    begin, rayonId, search, grossisteId);
        } catch (ValorisationIndisponibleException e) {
            repondreValorisationIndisponible(response, e);
        }
    }

    /**
     * Valorisation impossible a calculer : page lisible dans l'onglet ouvert par « Imprimer » ou « Exporter Excel », a
     * la place de la page d'erreur 500 du serveur. Aucun detail technique n'est montre (il est dans le journal).
     */
    static void repondreValorisationIndisponible(HttpServletResponse response, ValorisationIndisponibleException e)
            throws IOException {
        if (response.isCommitted()) {
            return;
        }
        response.reset();
        response.setStatus(HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
        response.setContentType("text/html;charset=UTF-8");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(e.page());
    }

    private void traiter(HttpServletRequest request, HttpServletResponse response, TUser tUser, String action,
            String dtStart, String dtEnd, String groupeId, String tiersPayantId, String query, String typeTp,
            String end, String begin, String rayonId, String search, String grossisteId) throws IOException {
        String file = "";
        switch (SockServlet.Action.valueOf(action)) {
        case VALORISATION:
            int mode = Integer.parseInt(request.getParameter("action"));
            String lgGROSSISTEID = request.getParameter("lgGROSSISTEID");
            String lgZONEGEOID = request.getParameter("lgZONEGEOID");

            String lgFAMILLEARTICLEID = request.getParameter("lgFAMILLEARTICLEID");
            String typeStock = request.getParameter("typeStock");
            file = stockService.valorisation(tUser, mode, LocalDate.parse(dtStart), lgGROSSISTEID, lgFAMILLEARTICLEID,
                    lgZONEGEOID, end, begin, tUser.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), typeStock,
                    request.getParameter("tri"));
            break;

        case VALORISATION_EXCEL: {
            // Memes parametres que l'impression PDF ; le fichier est ecrit directement dans la
            // reponse (telechargement), pas de redirection vers un fichier genere sur disque.
            int modeXls = Integer.parseInt(request.getParameter("action"));
            byte[] xls = stockService.valorisationExcel(modeXls, LocalDate.parse(dtStart),
                    request.getParameter("lgGROSSISTEID"), request.getParameter("lgFAMILLEARTICLEID"),
                    request.getParameter("lgZONEGEOID"), end, begin, tUser.getLgEMPLACEMENTID().getLgEMPLACEMENTID(),
                    request.getParameter("typeStock"), request.getParameter("tri"));
            response.setContentType("application/vnd.ms-excel");
            response.setHeader("Content-Disposition", "attachment; filename=\""
                    + stockService.nomFichierValorisationExcel(tUser, LocalDate.parse(dtStart)) + "\"");
            response.setContentLength(xls.length);
            response.getOutputStream().write(xls);
            return;
        }

        case RUPTURE_PHARMAML:
            query = request.getParameter("query");

            file = stockService.rupturePharmaMl(tUser, LocalDate.parse(dtStart), LocalDate.parse(dtEnd), query,
                    grossisteId, tUser.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            break;

        case UG:
            file = stockService.venteUgDTO(tUser, LocalDate.parse(dtStart), LocalDate.parse(dtEnd), null);
            break;
        case VENTE_TIERS_PAYANT_GROUP:
            file = stockService.ventesTiersPayants(tUser, "rp_ventetpGroup", query, dtStart, dtEnd, tiersPayantId,
                    groupeId, typeTp);
            break;
        case VENTE_TIERS_PAYANT:
            file = stockService.ventesTiersPayants(tUser, "rp_ventetp", query, dtStart, dtEnd, tiersPayantId, groupeId,
                    typeTp);
            break;
        case ARTICLE_VENDUS_DETAIL:
        case ARTICLE_VENDUS_RECAP:
            String user = request.getParameter("user");
            int stock = 0;
            int nbre = 0;
            Integer qteVendu = null;
            try {
                stock = Integer.parseInt(request.getParameter("stock"));
            } catch (Exception e) {
            }
            try {
                nbre = Integer.parseInt(request.getParameter("nbre"));
            } catch (Exception e) {
            }
            try {
                qteVendu = Integer.valueOf(request.getParameter("qteVendu"));
            } catch (Exception e) {
            }

            String typeTransaction = request.getParameter("typeTransaction");
            String stockFiltre = request.getParameter("stockFiltre");
            String prixachatFiltre = request.getParameter("prixachatFiltre");

            String hEnd = request.getParameter("hEnd");
            String hStart = request.getParameter("hStart");
            String type = request.getParameter("type");
            SalesStatsParams body = new SalesStatsParams();
            body.setUserId(tUser);
            body.setUser(user);
            body.setQuery(query);
            body.setStatut(Constant.STATUT_IS_CLOSED);
            body.setAll(true);
            // Meme base de filtre stock que l'ecran (case « Inclure le stock reserve »)
            body.setAvecStockReserve(!"false".equals(request.getParameter("avecStockReserve")));
            body.setStock(stock);
            body.setRayonId(rayonId);
            body.setTypeTransaction(typeTransaction);
            body.setStockFiltre(stockFiltre);
            body.setPrixachatFiltre(prixachatFiltre);
            body.setNbre(nbre);
            body.setQteVendu(qteVendu);
            // Operateur propre a la quantite vendue (demande du 05/10) : total vendu par produit.
            String qteVenduFiltre = request.getParameter("qteVenduFiltre");
            body.setQteVenduFiltre(
                    qteVenduFiltre == null || qteVenduFiltre.trim().isEmpty() ? null : qteVenduFiltre.trim());
            body.setGrossisteId(StringUtils.isNotEmpty(grossisteId) ? grossisteId : null);
            try {
                body.setDtEnd(LocalDate.parse(dtEnd));
            } catch (Exception e) {
            }
            try {
                body.sethEnd(LocalTime.parse(hEnd));
            } catch (Exception e) {
            }
            try {
                body.sethStart(LocalTime.parse(hStart));
            } catch (Exception e) {
            }
            try {
                body.setDtStart(LocalDate.parse(dtStart));

            } catch (Exception e) {
            }
            file = stockService.articlesVendusRecap(body, action, type);
            break;
        case SUIVI_MVT_PRODUIT:
            String categorieId = request.getParameter("categorieId");
            String fabricantId = request.getParameter("fabricantId");
            MvtArticleParams articleParams = new MvtArticleParams();
            articleParams.setAll(true);
            articleParams.setDtStart(LocalDate.parse(dtStart));
            articleParams.setDtEnd(LocalDate.parse(dtEnd));
            articleParams.setSearch(search);
            articleParams.setFabricantId(fabricantId);
            articleParams.setCategorieId(categorieId);
            articleParams.setRayonId(rayonId);
            articleParams.setMagasinId(tUser.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            file = stockService.suivitMvtArcticle(articleParams, tUser);
            break;

        default:
            break;
        }
        response.sendRedirect(request.getContextPath() + file);
    }

    // <editor-fold defaultstate="collapsed" desc="HttpServlet methods. Click on the + sign on the left to edit the
    // code.">
    /**
     * Handles the HTTP <code>GET</code> method.
     *
     * @param request
     *            servlet request
     * @param response
     *            servlet response
     *
     * @throws ServletException
     *             if a servlet-specific error occurs
     * @throws IOException
     *             if an I/O error occurs
     */
    @Override
    protected void doGet(HttpServletRequest request, HttpServletResponse response)
            throws ServletException, IOException {
        processRequest(request, response);
    }

    /**
     * Handles the HTTP <code>POST</code> method.
     *
     * @param request
     *            servlet request
     * @param response
     *            servlet response
     *
     * @throws ServletException
     *             if a servlet-specific error occurs
     * @throws IOException
     *             if an I/O error occurs
     */
    @Override
    protected void doPost(HttpServletRequest request, HttpServletResponse response)
            throws ServletException, IOException {
        processRequest(request, response);
    }

    /**
     * Returns a short description of the servlet.
     *
     * @return a String containing servlet description
     */
    @Override
    public String getServletInfo() {
        return "Short description";
    }// </editor-fold>

}