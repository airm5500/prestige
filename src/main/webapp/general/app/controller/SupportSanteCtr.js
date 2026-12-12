/* global Ext */

Ext.define('testextjs.controller.SupportSanteCtr', {
    extend: 'Ext.app.Controller',

    views: ['testextjs.view.support.SupportSante'],
    refs: [
        {
            ref: 'santePanel',
            selector: 'supportsante'
        }
    ],
    init: function (application) {
        this.control({
            'supportsante': {
                afterrender: this.doLoad
            },
            'supportsante button#btnActualiser': {
                click: this.doLoad
            },
            'supportsante button#btnCoherence': {
                click: this.onCoherence
            },
            'supportsante button#btnExportDiag': {
                click: this.onExportDiagnostic
            },
            'supportsante button#btnDiagPoste': {
                click: this.onDiagPoste
            },
            'supportsante button#btnDiagPosteFichier': {
                click: this.onDiagPosteFichier
            }
        });
    },

    /* Diagnostic du poste : le bouton porte l'etat (pas de fenetre), le resultat s'affiche sous les indicateurs. */
    onDiagPoste: function (btn) {
        const me = this;
        btn.disable();
        btn.setText('Diagnostic en cours (1 à 2 min) . . .');
        /* retour de Codex : l'ancien resultat et son telechargement disparaissent pendant le nouveau releve */
        me.getSantePanel().down('#btnDiagPosteFichier').hide();
        me.getSantePanel().down('#posteContent').update('');
        me.echecsSuivi = 0;
        Ext.Ajax.request({
            method: 'POST',
            url: '../api/v1/support/diagnostic/poste',
            timeout: 30000,
            success: function () {
                me.suivreDiagPoste(btn);
            },
            failure: function (response) {
                me.finDiagPoste(btn, {etat: 'echec', erreur: response && response.status === 403
                            ? 'Ce compte n\'a pas le droit de lancer le diagnostic du poste' : 'Le serveur ne répond pas'});
            }
        });
    },

    suivreDiagPoste: function (btn) {
        const me = this;
        Ext.defer(function () {
            if (btn.isDestroyed) {
                return;
            }
            Ext.Ajax.request({
                method: 'GET',
                url: '../api/v1/support/diagnostic/poste',
                timeout: 30000,
                success: function (response) {
                    const r = Ext.JSON.decode(response.responseText, true) || {};
                    if (r.etat === 'en cours') {
                        me.suivreDiagPoste(btn);
                    } else {
                        me.finDiagPoste(btn, r);
                    }
                },
                failure: function (response) {
                    /* retour de Codex : pas de suivi sans fin (session expiree, droit retire, serveur arrete) */
                    me.echecsSuivi = (me.echecsSuivi || 0) + 1;
                    if (response && (response.status === 401 || response.status === 403) || me.echecsSuivi >= 10) {
                        me.finDiagPoste(btn, {etat: 'echec', erreur: response && response.status === 401
                                    ? 'Session expirée : reconnectez-vous' : 'Le serveur ne répond plus'});
                    } else {
                        me.suivreDiagPoste(btn);
                    }
                }
            });
        }, 3000);
    },

    finDiagPoste: function (btn, r) {
        const panel = this.getSantePanel();
        if (!panel || btn.isDestroyed) {
            return;
        }
        btn.enable();
        btn.setText('Diagnostic du poste');
        panel.down('#btnDiagPosteFichier').setVisible(r.etat === 'fini');
        panel.down('#posteContent').update(this.htmlDiagPoste(r));
    },

    htmlDiagPoste: function (r) {
        const e = Ext.String.htmlEncode;
        let h = '<h3 style="margin-top:18px;">Diagnostic du poste</h3>';
        if (r.etat !== 'fini') {
            return h + '<p style="color:#b00;">Diagnostic impossible : ' + e(r.erreur || 'raison inconnue') + '</p>';
        }
        const rap = r.rapport || {}, anomalies = rap.anomalies || [], parties = rap.parties || [];
        h += '<p>Fait le ' + e(r.fin || '') + (r.utilisateur ? ' par ' + e(r.utilisateur) : '') + '.</p>';
        if (anomalies.length === 0) {
            h += '<p><b>Aucune anomalie relevée.</b></p>';
        } else {
            h += '<p><b>' + anomalies.length + ' point(s) à regarder :</b></p><ul class="diag-poste-anomalies">';
            Ext.Array.each(anomalies, function (a) {
                h += '<li><b>' + e(a.partie) + '</b> : ' + e(a.ligne) + '</li>';
            });
            h += '</ul>';
        }
        Ext.Array.each(parties, function (p) {
            h += '<details class="diag-poste-partie"><summary style="cursor:pointer;font-weight:bold;padding:4px 0;">'
                    + e(p.titre) + '</summary><pre style="white-space:pre-wrap;margin:4px 0 8px 12px;">'
                    + e((p.lignes || []).join('\n')) + '</pre></details>';
        });
        return h;
    },

    onDiagPosteFichier: function () {
        const iframe = document.createElement('iframe');
        iframe.style.display = 'none';
        iframe.src = '../api/v1/support/diagnostic/poste/fichier';
        document.body.appendChild(iframe);
        Ext.defer(function () {
            if (iframe.parentNode) {
                iframe.parentNode.removeChild(iframe);
            }
        }, 60000);
    },

    onExportDiagnostic: function () {
        // Telechargement du zip via une iframe cachee (sans quitter l'application).
        try {
            var iframe = document.createElement('iframe');
            iframe.style.display = 'none';
            iframe.src = '/prestige/api/v1/support/diagnostic/export';
            document.body.appendChild(iframe);
            Ext.defer(function () {
                if (iframe.parentNode) {
                    iframe.parentNode.removeChild(iframe);
                }
            }, 60000);
        } catch (e) {
            Ext.Msg.alert('Message', 'Impossible de lancer l\'export du diagnostic');
        }
    },

    onCoherence: function () {
        const me = this;
        Ext.Msg.confirm('Contrôles de cohérence',
                'Lancer maintenant tous les contrôles de cohérence actifs ?', function (btn) {
                    if (btn !== 'yes') {
                        return;
                    }
                    const progress = Ext.MessageBox.wait('Analyse en cours . . .', 'Contrôles de cohérence');
                    Ext.Ajax.request({
                        method: 'POST',
                        url: '../api/v1/support/coherence/run',
                        headers: {'Content-Type': 'application/json'},
                        success: function (response) {
                            progress.hide();
                            const result = Ext.JSON.decode(response.responseText, true) || {};
                            me.showCoherenceResult(result.data || []);
                        },
                        failure: function () {
                            progress.hide();
                            Ext.Msg.alert('Message', 'Un problème avec le serveur');
                        }
                    });
                });
    },

    showCoherenceResult: function (lignes) {
        let html;
        if (!lignes || lignes.length === 0) {
            html = '<p>Aucun contrôle actif.</p>';
        } else {
            html = '<table style="border-collapse:collapse;width:100%;">'
                    + '<tr><th style="padding:6px;border:1px solid #ccc;text-align:left;">Contrôle</th>'
                    + '<th style="padding:6px;border:1px solid #ccc;">Cas détectés</th>'
                    + '<th style="padding:6px;border:1px solid #ccc;">Mode</th>'
                    + '<th style="padding:6px;border:1px solid #ccc;">dont nouveaux</th></tr>';
            Ext.Array.each(lignes, function (l) {
                const nb = (l.erreur ? '<span style="color:red;">erreur</span>' : (l.nbCas || 0));
                const color = l.erreur ? 'red' : ((l.nbCas || 0) > 0 ? 'orange' : 'green');
                html += '<tr><td style="padding:6px;border:1px solid #ccc;">'
                        + Ext.String.htmlEncode(l.libelle || l.code || '') + '</td>'
                        + '<td style="padding:6px;border:1px solid #ccc;text-align:center;color:' + color
                        + ';font-weight:bold;">' + nb + '</td>'
                        + '<td style="padding:6px;border:1px solid #ccc;text-align:center;">'
                        + (l.dryRun ? 'observation' : 'ticket auto') + '</td>'
                        + '<td class="coherence-nouveaux" style="padding:6px;border:1px solid #ccc;text-align:center;'
                        + ((l.nbNouveaux || 0) > 0 ? 'color:red;font-weight:bold;' : '') + '">'
                        + (l.erreur ? '' : (l.nbNouveaux || 0)) + '</td></tr>';
                if (l.erreur) {
                    html += '<tr><td colspan="4" style="padding:4px 6px;border:1px solid #ccc;color:red;font-size:11px;">'
                            + Ext.String.htmlEncode(l.erreur) + '</td></tr>';
                }
            });
            html += '</table>'
                    + '<p style="margin-top:8px;">Le détail des anomalies est consultable dans '
                    + '<b>Diagnostic &amp; bugs</b> (type COHERENCE).</p>';
        }
        Ext.create('Ext.window.Window', {
            title: 'Résultat des contrôles de cohérence',
            modal: true,
            width: 620,
            maxHeight: 500,
            autoScroll: true,
            bodyPadding: 12,
            html: html
        }).show();
        this.doLoad();
    },

    doLoad: function () {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/support/sante',
            success: function (response) {
                const result = Ext.JSON.decode(response.responseText, true) || {};
                me.render(result.data || {});
            },
            failure: function () {
                me.render(null);
            }
        });
    },

    render: function (data) {
        const content = this.getSantePanel().down('#santeContent');
        if (!content) {
            return;
        }
        if (!data) {
            content.update('<p style="color:red;font-weight:bold;">Impossible de charger les indicateurs '
                    + '(serveur injoignable).</p>');
            return;
        }
        const ok = function (flag, oui, non) {
            return flag ? '<span style="color:green;font-weight:bold;">' + oui + '</span>'
                    : '<span style="color:red;font-weight:bold;">' + non + '</span>';
        };
        const row = function (label, value) {
            return '<tr><td style="padding:6px;border:1px solid #ccc;font-weight:bold;">' + label
                    + '</td><td style="padding:6px;border:1px solid #ccc;">' + value + '</td></tr>';
        };
        const uptime = data.uptimeMinutes || 0;
        let html = '<h3>Indicateurs techniques</h3>';
        html += '<table style="border-collapse:collapse;min-width:60%;">';
        html += row('Base de données', ok(data.baseConnectee, 'Connectée', 'Injoignable')
                + (data.baseConnectee ? ' (latence : ' + data.latenceBaseMs + ' ms)' : ''));
        html += row('Mémoire JVM', data.jvmMemoireUtiliseeMo + ' Mo utilisés / ' + data.jvmMemoireMaxMo + ' Mo max');
        html += row('Serveur démarré depuis', Math.floor(uptime / 60) + ' h ' + (uptime % 60) + ' min');
        html += row('Erreurs (24 dernières heures)', data.erreurs24h);
        html += row('Erreurs (7 derniers jours)', data.erreurs7j);
        html += row('Tickets ouverts', data.ticketsOuverts);
        html += row('E-mail support (destinataire)', ok(data.emailSupportConfigure, 'Configuré', 'Non configuré'));
        html += row('E-mail expéditeur', ok(data.emailExpediteurConfigure, 'Configuré', 'Non configuré')
                + ' &nbsp; SMTP : ' + Ext.String.htmlEncode(data.smtpHost || ''));
        /* retour du 23/10 : identifiants SMS hors du code ; dit s'ils sont renseignes, et lesquels manquent */
        const sms = data.sms || null;
        if (sms) {
            html += row('SMS', ok(sms.configure, 'Configuré', 'Non configuré') + ' &nbsp; '
                    + Ext.String.htmlEncode((sms.fournisseur || 'aucun fournisseur') + (sms.enVigueur ? '' : ' (repli, aucun fournisseur en vigueur)'))
                    + (sms.manquants && sms.manquants.length ? ' &nbsp; À renseigner (Fournisseurs SMS) : '
                            + Ext.String.htmlEncode(sms.manquants.join(', ')) : ''));
        }
        html += row('Dossier support', Ext.String.htmlEncode(data.dossierSupport || '')
                + (data.espaceDisqueLibreMo >= 0 ? ' (' + data.espaceDisqueLibreMo + ' Mo libres)' : ''));
        html += '</table>';

        const incidents = data.derniersIncidents || [];
        html += '<h3>Derniers incidents</h3>';
        if (incidents.length === 0) {
            html += '<p>Aucun incident récent.</p>';
        } else {
            html += '<table style="border-collapse:collapse;min-width:60%;">'
                    + '<tr><th style="padding:6px;border:1px solid #ccc;">Date</th>'
                    + '<th style="padding:6px;border:1px solid #ccc;">Niveau</th>'
                    + '<th style="padding:6px;border:1px solid #ccc;">Module</th>'
                    + '<th style="padding:6px;border:1px solid #ccc;">Message</th>'
                    + '<th style="padding:6px;border:1px solid #ccc;">Occ.</th>'
                    + '<th style="padding:6px;border:1px solid #ccc;">Constaté par (poste)</th></tr>';
            Ext.Array.each(incidents, function (incident) {
                const color = incident.niveau === 'FATAL' ? 'darkred' : 'red';
                html += '<tr><td style="padding:6px;border:1px solid #ccc;">'
                        + Ext.String.htmlEncode(incident.date || '') + '</td>'
                        + '<td style="padding:6px;border:1px solid #ccc;color:' + color + ';font-weight:bold;">'
                        + Ext.String.htmlEncode(incident.niveau || '') + '</td>'
                        + '<td style="padding:6px;border:1px solid #ccc;">'
                        + Ext.String.htmlEncode(incident.module || '') + '</td>'
                        + '<td style="padding:6px;border:1px solid #ccc;">'
                        + Ext.String.htmlEncode(incident.message || '') + '</td>'
                        + '<td style="padding:6px;border:1px solid #ccc;text-align:center;">'
                        + incident.occurrences + '</td>'
                        + '<td style="padding:6px;border:1px solid #ccc;">'
                        + Ext.String.htmlEncode(incident.utilisateur || '') + '</td></tr>';
            });
            html += '</table>';
        }
        content.update(html);
    }
});
